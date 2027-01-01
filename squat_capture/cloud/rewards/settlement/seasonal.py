"""Opt-in, one-shot balance adjustments. The server clock is authoritative."""
import logging
import re
import sqlite3
import threading
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from squat_capture.cloud.auth.token_hash import digest
from squat_capture.shared.support.squat_rates import MAX_OWED


@dataclass(frozen=True)
class Campaign:
    key: str
    title: str
    user: str
    login: str
    midnight: datetime
    amount: int
    kind: str
    label: str
    explanation: str
    asset: str
    duration: int
    replay: int = 600

    @property
    def due(self):
        return self.midnight.timestamp()


ROLLOVER = Campaign(
    'new_year_debt_2027', 'The Great Debt Rollover', '124351362', 'nannersowo',
    datetime(2027, 1, 1, tzinfo=ZoneInfo('America/Los_Angeles')),
    1000, 'new_year_penalty', 'New Year Debt Penalty',
    '2027 rolled over. So did your squat debt.', 'Midnight.webm', 11500)


# SQLite UTC write time, never a Twitch event's timestamp. Even writes by a
# different worker while the timer is down update this pre-midnight checkpoint.
CHECKPOINT = """CREATE TRIGGER seasonal_checkpoint AFTER UPDATE OF owed ON users
WHEN OLD.owed <> NEW.owed
BEGIN
    UPDATE seasonal_events SET midnight_owed=NEW.owed
    WHERE user_id=NEW.id AND status='armed'
      AND CAST(strftime('%s','now') AS INTEGER)<due;
END"""


def install(db):
    db.execute("""CREATE TABLE IF NOT EXISTS seasonal_events(
        event_id TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        due INTEGER NOT NULL, midnight_owed INTEGER, status TEXT NOT NULL
          CHECK(status IN ('armed','applied','skipped','pending_review')),
        settled REAL, reason TEXT, ledger_seq INTEGER UNIQUE REFERENCES activity_ledger(seq) ON DELETE CASCADE,
        kind TEXT, label TEXT, explanation TEXT, animation_id TEXT UNIQUE, claimed REAL,
        PRIMARY KEY(event_id,user_id))""")
    db.execute("""CREATE TABLE IF NOT EXISTS seasonal_audience(
        event_id TEXT NOT NULL, user_id TEXT NOT NULL, instance TEXT NOT NULL,
        last_seen REAL NOT NULL, delivered INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY(event_id,user_id,instance),
        FOREIGN KEY(event_id,user_id) REFERENCES seasonal_events(event_id,user_id) ON DELETE CASCADE)""")


def utc_now():
    return datetime.now(timezone.utc)


class Seasonal:
    def __init__(self, store, campaign=ROLLOVER, clock=utc_now):
        self.store, self.event, self.clock = store, campaign, clock
        self.stop_event = threading.Event()

    def now(self):
        value = self.clock()
        if value.utcoffset() is None:
            raise ValueError('Expected an aware clock')
        return value.timestamp()

    def check(self):
        e = self.event
        with self.store.connection(notify_uid=e.user) as db:
            db.execute('BEGIN IMMEDIATE')
            now = self.now()
            identity = db.execute('SELECT login,has_credentials FROM users WHERE id=?', (e.user,)).fetchone()
            if not identity or not identity[1] or identity[0].casefold() != e.login:
                logging.error('%s disabled: verified Twitch ID/login for broadcaster not found', e.key)
                return 'unverified'
            key = (e.key, e.user)
            row = db.execute('SELECT * FROM seasonal_events WHERE event_id=? AND user_id=?', key).fetchone()
            if row and row['status'] != 'armed':
                return row['status']
            trigger = db.execute("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='seasonal_checkpoint'").fetchone()
            if not row and now < e.due:
                if not trigger:
                    db.execute(CHECKPOINT)
                # Recheck the boundary after DDL. Never arm from a late balance.
                now = self.now()
                if now < e.due:
                    db.execute("""INSERT INTO seasonal_events(event_id,user_id,due,midnight_owed,status)
                                  SELECT ?,id,?,owed,'armed' FROM users WHERE id=?""", (e.key, e.due, e.user))
                    return 'armed'
            if row and now < e.due:
                return 'armed'
            reason = None
            if not row or not trigger or trigger[0] != CHECKPOINT or row['due'] != e.due:
                reason = 'Missing or unverifiable midnight checkpoint'
            elif now >= (e.midnight + timedelta(days=1)).timestamp():
                reason = 'Settlement day expired'
            elif row['midnight_owed'] is None or row['midnight_owed'] < 0:
                reason = 'Invalid midnight balance'
            elif row['midnight_owed'] == 0:
                db.execute("""UPDATE seasonal_events SET status='skipped',settled=?
                           WHERE event_id=? AND user_id=?""", (now, *key))
                return 'skipped'
            balance = db.execute('SELECT owed FROM users WHERE id=?', (e.user,)).fetchone()[0]
            if not reason and not 0 <= balance <= MAX_OWED - e.amount:
                reason = 'Counter limit requires review'
            if reason:
                db.execute("""INSERT INTO seasonal_events(event_id,user_id,due,status,settled,reason)
                    VALUES(?,?,?,'pending_review',?,?) ON CONFLICT(event_id,user_id) DO UPDATE SET
                    status=excluded.status,settled=excluded.settled,reason=excluded.reason""", (*key, e.due, now, reason))
                logging.error('%s pending_review: %s', e.key, reason)
                return 'pending_review'

            # System adjustment, never a reward receipt. For late settlement
            # add to the current balance without undoing intervening reps.
            seq = db.execute("""INSERT INTO activity_ledger(user_id,kind,created,owed_before,owed_after)
                                VALUES(?,'adjustment',?,?,?)""", (e.user, now, balance, balance+e.amount)).lastrowid
            db.execute('UPDATE users SET owed=owed+? WHERE id=?', (e.amount, e.user))
            db.execute("""UPDATE seasonal_events SET status='applied',settled=?,ledger_seq=?,kind=?,label=?,
                          explanation=?,animation_id=? WHERE event_id=? AND user_id=?""",
                       (now, seq, e.kind, e.label, e.explanation, uuid.uuid4().hex, *key))
            return 'applied'

    def media_allowed(self, path):
        # The capability is only sent in a claimed overlay event, never in a public report.
        e = self.event
        if not e.due <= self.now() < e.due + e.replay + 30:
            return False
        with self.store.connection() as db:
            match = db.execute("""SELECT animation_id FROM seasonal_events WHERE event_id=? AND user_id=?
                               AND status='applied' AND claimed IS NOT NULL""", (e.key, e.user)).fetchone()
        return bool(match and path == f'/assets/seasonal/{match[0]}/{e.asset}')

    def claim(self, token, instance):
        """One unguessable document ID per page load, retained across transports.
        Track only the final seconds before the event. Existing documents fan
        out once each, otherwise the first late document consumes the replay.
        """
        e = self.event
        now = self.now()
        if not re.fullmatch('[0-9a-f]{32}', instance) or not e.due-20 <= now < e.due+e.replay:
            return None
        key = (e.key, e.user)
        with self.store.connection() as db:
            if not db.execute('SELECT 1 FROM overlays WHERE hash=? AND user_id=?',
                              (digest(token), e.user)).fetchone():
                return None
            db.execute('BEGIN IMMEDIATE')
            now = self.now()
            row = db.execute("""SELECT s.* FROM seasonal_events s JOIN overlays o USING(user_id)
                              WHERE event_id=? AND user_id=? AND o.hash=?""", (*key, digest(token))).fetchone()
            if not row or now >= e.due + e.replay:
                return None
            if row['status'] == 'armed' and now < e.due:
                db.execute("""INSERT INTO seasonal_audience(event_id,user_id,instance,last_seen)
                              VALUES(?,?,?,?) ON CONFLICT(event_id,user_id,instance)
                              DO UPDATE SET last_seen=excluded.last_seen""", (*key, instance, now))
                return None
            if row['status'] != 'applied' or now < e.due:
                return None
            member = db.execute("""UPDATE seasonal_audience SET delivered=1 WHERE event_id=?
                                AND user_id=? AND instance=? AND delivered=0 AND last_seen>=?""",
                                (*key, instance, e.due-12)).rowcount
            if not member and row['claimed'] is not None:
                return None
            if row['claimed'] is None:
                # Give pre-connected sources a heartbeat to collect their events.
                if not member and now < row['settled'] + 6 and db.execute(
                        'SELECT 1 FROM seasonal_audience WHERE event_id=? AND user_id=? AND last_seen>=?',
                        (*key, e.due-12)).fetchone():
                    return None
                db.execute("UPDATE seasonal_events SET claimed=? WHERE event_id=? AND user_id=?", (now, *key))
            return dict(id=row['animation_id'], kind='seasonal', label=e.label, amount=e.amount,
                        src=f"/assets/seasonal/{row['animation_id']}/{e.asset}", ms=e.duration,
                        remaining_ms=int((e.due+e.replay-now)*1000))

    def start(self):
        self.thread = threading.Thread(target=self.run, name='seasonal-settlement', daemon=True)
        self.thread.start()

    def run(self):
        while not self.stop_event.is_set():
            try:
                result = self.check()
                logging.warning('%s: %s', self.event.key, result)
                if result != 'armed':
                    return
                self.stop_event.wait(max(0, min(3600, self.event.due-self.now())))
            except sqlite3.Error:
                logging.exception('Seasonal settlement rolled back, retrying')
                self.stop_event.wait(1)

    def stop(self):
        self.stop_event.set()
        self.thread.join(timeout=12)
