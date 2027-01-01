"""Optional origin budget for large public media, fonts and camera binaries."""
import sqlite3
from contextlib import closing
from datetime import datetime, timezone


class DownloadBudget:
    MIN_SIZE = 128 * 1024

    def __init__(self, database, megabytes):
        self.path = str(database) + '.downloads.sqlite3'
        self.limit = megabytes * 1_000_000

    @classmethod
    def large(cls, mime, size):
        return size >= cls.MIN_SIZE and mime.startswith(
            ('image/', 'video/', 'audio/', 'font/', 'application/wasm'))

    def protects(self, mime, size):
        return self.limit > 0 and self.large(mime, size)

    def reserve(self, size, now=None):
        """Return zero on success or seconds until the next UTC month.

        Reserve before writing the body. An interrupted download still counts.
        The conditional upsert serializes concurrent requests across processes.
        """
        now = now or datetime.now(timezone.utc)
        month = now.strftime('%Y-%m')
        if size <= self.limit:
            with closing(sqlite3.connect(self.path, timeout=1)) as db, db:
                db.execute('CREATE TABLE IF NOT EXISTS downloads (month TEXT PRIMARY KEY, used INTEGER NOT NULL)')
                result = db.execute(
                    'INSERT INTO downloads VALUES (?, ?) ON CONFLICT(month) DO UPDATE '
                    'SET used = used + excluded.used WHERE used + excluded.used <= ?',
                    (month, size, self.limit))
                if result.rowcount == 1:
                    return 0
        reset = datetime(now.year + now.month // 12, now.month % 12 + 1, 1, tzinfo=timezone.utc)
        return max(1, int(reset.timestamp()) - int(now.timestamp()))
