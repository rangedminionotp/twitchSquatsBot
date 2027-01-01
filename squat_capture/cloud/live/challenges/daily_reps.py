"""Daily broadcaster completion budgets, separate from incoming orders."""
from squat_capture.cloud.live.challenges.rep_rules import daily_budget, local_day_bounds, validate_daily_limit


def install(db):
    db.executescript("""
        CREATE TABLE IF NOT EXISTS broadcaster_rep_log (
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            recorded REAL NOT NULL, reps INTEGER NOT NULL,
            challenge_seq INTEGER REFERENCES challenges(seq) ON DELETE SET NULL);
        CREATE INDEX IF NOT EXISTS broadcaster_rep_day
            ON broadcaster_rep_log(user_id, recorded);
    """)
    db.execute('BEGIN IMMEDIATE')
    if 'challenge_seq' not in {row['name'] for row in db.execute('PRAGMA table_info(broadcaster_rep_log)')}:
        db.execute('ALTER TABLE broadcaster_rep_log ADD COLUMN challenge_seq INTEGER REFERENCES challenges(seq) ON DELETE SET NULL')
        for (uid,) in db.execute('SELECT DISTINCT user_id FROM broadcaster_rep_log').fetchall():
            _link_previous_sets(db, uid)


def _link_previous_sets(db, uid):
    # Only one run can accept reps at a time. A report never spans two runs.
    # Match insertion order, not timestamps, which can tie or change with the clock.
    runs = db.execute("""SELECT r.challenge_seq,r.accepted,c.done FROM capture_runs r
                         JOIN challenges c ON c.seq=r.challenge_seq AND c.user_id=r.user_id
                         WHERE r.user_id=? AND (r.accepted>0 OR c.done>0) ORDER BY r.rowid""", (uid,))
    log = db.execute('SELECT rowid,reps FROM broadcaster_rep_log WHERE user_id=? ORDER BY rowid', (uid,))
    links = []
    for seq, accepted, done in runs:
        if accepted != done:
            return
        remaining = accepted
        while remaining:
            row = next(log, None)
            if row is None or not 0 < row['reps'] <= remaining:
                return
            remaining -= row['reps']
            links.append((seq, uid, row['rowid']))
    # Imported or incomplete logs stay ungrouped unless every boundary matches.
    if next(log, None) is None:
        db.executemany('UPDATE broadcaster_rep_log SET challenge_seq=? WHERE user_id=? AND rowid=?', links)


class DailyReps:
    def __init__(self, store, clock):
        self.store, self.clock = store, clock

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
