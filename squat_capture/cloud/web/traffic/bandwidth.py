"""Monthly origin traffic guard. Render measures workspace usage separately."""
import logging
import re
import sqlite3
import threading
from contextlib import closing
from datetime import datetime, timezone

MIB = 1024 * 1024
WARN, MEDIA, PUBLIC, EMERGENCY = 80, 90, 95, 98


def parse_guard(value):
    # A single rollout setting binds the opening balance to one UTC month.
    match = re.fullmatch(r'(\d{1,8})(?:,(\d{4}-(?:0[1-9]|1[0-2])):(\d{1,8}))?', value)
    if not match or (int(match[1]) == 0 and match[2]):
        raise ValueError('CLOUD_BANDWIDTH_GUARD must be MiB or MiB,YYYY-MM:usedMiB')
    return int(match[1]) * MIB, match[2], int(match[3] or 0) * MIB


class BandwidthGuard:
    """One instance per service. Prepay small blocks to avoid a disk sync per ping.

    Only month and reserved byte counts are persisted. Restarting can overcount
    a partial block, never refund it. No shared tables with account data.
    """
    BLOCK = 64 * 1024

    def __init__(self, database, config, clock=None):
        self.limit, self.initial_month, self.initial = parse_guard(config)
        self.path = str(database) + '.traffic.sqlite3'
        self.clock = clock or (lambda: datetime.now(timezone.utc))
        self.lock = threading.Lock()
        self.month = None
        self.used = self.credit = self.stage = 0
        self.failed = False

    def _update(self):
        stage = next((n for n in (EMERGENCY, PUBLIC, MEDIA, WARN)
                      if self.used * 100 >= n * self.limit), 0)
        if stage != self.stage:
            self.stage = stage
            logging.warning('Monthly traffic guard %s: level %d, estimated %d of %d MiB',
                            self.month, stage, self.used // MIB, self.limit // MIB)

    def _reserve(self, size):
        # Reconcile the starting floor once per month. A redeploy with the
        # same setting must not add the opening balance a second time.
        floor = self.initial if self.month == self.initial_month else 0
        with closing(sqlite3.connect(self.path, timeout=1)) as db, db:
            db.execute('BEGIN IMMEDIATE')
            db.execute('CREATE TABLE IF NOT EXISTS traffic (month TEXT PRIMARY KEY, reserved INTEGER NOT NULL)')
            row = db.execute('SELECT reserved FROM traffic WHERE month=?', (self.month,)).fetchone()
            reserved = max(floor, row[0] if row else 0)
            need = max(0, size - self.credit)
            extra = max(need, self.BLOCK) if need else 0
            if extra or not row or reserved != row[0]:
                db.execute('INSERT OR REPLACE INTO traffic VALUES (?,?)', (self.month, reserved + extra))
        self.used = reserved - self.credit
        self.credit += extra

    def _refresh(self):
        month = self.clock().strftime('%Y-%m')
        if self.month != month:
            self.month = month
            self.credit = self.used = 0
            self.failed = False
            try:
                self._reserve(0)
                self._update()
            except sqlite3.Error:
                self._fail()

    def _fail(self):
        self.failed = True
        self.stage = EMERGENCY
        logging.error('Monthly traffic ledger unavailable. Maintenance until restart or UTC rollover.')

    def level(self):
        if not self.limit:
            return 0
        with self.lock:
            self._refresh()
            return self.stage

    def notice(self):
        if not self.limit:
            return None
        with self.lock:
            self._refresh()
            if self.stage:
                # Whole percentages keep idle console validators stable.
                return {'level': self.stage, 'percent': self.used * 100 // self.limit,
                        'limit_mib': self.limit // MIB}

    def charge(self, size, cutoff=EMERGENCY):
        """Reserve before sending. Never let a single transfer jump the cutoff."""
        if not self.limit:
            return True
        with self.lock:
            self._refresh()
            if self.failed or self.stage >= cutoff:
                return False
            # Leave a small allowance for framing and unobserved egress.
            size += (size + 19) // 20
            if (self.used + size) * 100 > self.limit * cutoff:
                if cutoff != EMERGENCY:
                    return False
                # Latch maintenance even when the next transfer cannot fit.
                # A short denial must not leave the service accepting writes.
                size = (self.limit * cutoff + 99) // 100 - self.used
                allowed = False
            else:
                allowed = True
            if size > self.credit:
                try:
                    self._reserve(size)
                except sqlite3.Error:
                    self._fail()
                    return False
                if self.used >= self.limit * cutoff // 100 or (allowed and (self.used + size) * 100 > self.limit * cutoff):
                    self._update()
                    return False
            self.credit -= size
            self.used += size
            self._update()
            return allowed
