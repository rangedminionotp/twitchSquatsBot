"""Daily broadcaster completion budgets, separate from incoming orders."""
from squat_capture.cloud.rep_rules import daily_budget, local_day_bounds, validate_daily_limit


class DailyReps:
    def __init__(self, store, clock):
        self.store, self.clock = store, clock
        with store.connection() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS broadcaster_rep_log (
                    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    recorded REAL NOT NULL, reps INTEGER NOT NULL);
                CREATE INDEX IF NOT EXISTS broadcaster_rep_day
                    ON broadcaster_rep_log(user_id, recorded);
            """)

    def snapshot(self, db, uid, now):
        row = db.execute("SELECT rep_limit,timezone FROM broadcaster_rep_limits WHERE user_id=?", (uid,)).fetchone()
        limit, timezone = (row["rep_limit"], row["timezone"]) if row else (0, None)
        start, end = local_day_bounds(now, timezone)
        completed = db.execute(
            "SELECT COALESCE(SUM(reps),0) FROM broadcaster_rep_log WHERE user_id=? AND recorded>=? AND recorded<?",
            (uid, start, end),
        ).fetchone()[0]
        return daily_budget(limit, timezone, completed)

    def state(self, uid):
        with self.store.connection() as db:
            return self.snapshot(db, uid, self.clock())

    def save(self, uid, limit, timezone):
        validate_daily_limit(limit, timezone)
        with self.store.connection(notify_uid=uid) as db:
            db.execute(
                "INSERT INTO broadcaster_rep_limits VALUES(?,?,?) ON CONFLICT(user_id) "
                "DO UPDATE SET rep_limit=excluded.rep_limit,timezone=excluded.timezone", (uid, limit, timezone),
            )
            return self.snapshot(db, uid, self.clock())
