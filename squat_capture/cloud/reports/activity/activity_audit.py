"""Private, transactional history of counter changes. Never replay a receipt."""
import json
import time


def install(db):
    db.execute("""CREATE TABLE IF NOT EXISTS activity_ledger (
        seq INTEGER PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        event_key TEXT, created REAL NOT NULL,
        kind TEXT NOT NULL CHECK(kind IN ('opening','event','adjustment','workout')),
        owed_before INTEGER NOT NULL, owed_after INTEGER NOT NULL,
        completed INTEGER NOT NULL DEFAULT 0, facts TEXT,
        UNIQUE(user_id,event_key),
        FOREIGN KEY(user_id,event_key) REFERENCES event_receipts(user_id,event_key) ON DELETE CASCADE
    )""")
    db.execute("CREATE UNIQUE INDEX IF NOT EXISTS activity_opening ON activity_ledger(user_id) WHERE kind='opening'")
    db.execute("CREATE INDEX IF NOT EXISTS activity_changes ON activity_ledger(user_id,kind,created)")
    db.execute("CREATE INDEX IF NOT EXISTS activity_latest_event ON activity_ledger(user_id,seq) WHERE kind='event'")
    opening(db)


def opening(db, uid=None):
    # Pre-upgrade adjustments and reps at zero debt cannot be inferred from totals.
    statement = """INSERT OR IGNORE INTO activity_ledger(user_id,kind,created,owed_before,owed_after,completed)
        SELECT id,'opening',?,owed,owed,lifetime FROM users"""
    if uid is None:
        db.execute(statement, (time.time(),))
    else:
        db.execute(statement + ' WHERE id=?', (time.time(), uid))


def event(db, uid, key, facts=None):
    # Called after deduplication, before applying the signed amount, under the same write lock.
    db.execute("""INSERT INTO activity_ledger(user_id,kind,event_key,created,owed_before,owed_after,facts)
        SELECT u.id,'event',r.event_key,r.created,u.owed,u.owed+r.amount,?
        FROM users u JOIN event_receipts r ON r.user_id=u.id WHERE u.id=? AND r.event_key=?""",
               (json.dumps(facts) if facts else None, uid, key))


def adjustment(db, uid, value):
    db.execute("""INSERT INTO activity_ledger(user_id,kind,created,owed_before,owed_after)
        SELECT id,'adjustment',?,owed,? FROM users WHERE id=? AND owed<>?""",
               (time.time(), value, uid, value))


def workout(db, uid, now, before, after, reps):
    db.execute("""INSERT INTO activity_ledger(user_id,kind,created,owed_before,owed_after,completed)
                  VALUES(?,'workout',?,?,?,?)""", (uid, now, before, after, reps))


def balance(db, uid):
    row = db.execute("""WITH changes AS (
        SELECT *,LAG(owed_after) OVER (ORDER BY seq) AS previous
        FROM activity_ledger WHERE user_id=?
    )
    SELECT MIN(CASE WHEN l.kind='opening' THEN l.created END) AS since,
           SUM(CASE WHEN l.kind='opening' THEN owed_after ELSE owed_after-owed_before END) AS expected,
           SUM(completed) AS lifetime, COUNT(CASE WHEN previous<>owed_before OR
             (l.kind='event' AND owed_after-owed_before<>r.amount) THEN 1 END) AS gaps
    FROM changes l LEFT JOIN event_receipts r USING(user_id,event_key)""", (uid,)).fetchone()
    current = db.execute("SELECT owed,lifetime FROM users WHERE id=?", (uid,)).fetchone()
    if not current or row['since'] is None:
        return None
    return dict(since=row['since'], expected=row['expected'], actual=current['owed'], gaps=row['gaps'],
                lifetime_expected=row['lifetime'], lifetime_actual=current['lifetime'],
                matches=not row['gaps'] and row['expected']==current['owed'] and row['lifetime']==current['lifetime'])
