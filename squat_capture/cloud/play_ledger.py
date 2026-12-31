"""Transactional Play storage. Never write to the broadcaster's exercise queue."""
import secrets


def install(db):
    db.executescript("""
    CREATE TABLE IF NOT EXISTS play_channels(
        owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        round INTEGER NOT NULL DEFAULT 1, started REAL NOT NULL,
        balance INTEGER NOT NULL DEFAULT 0 CHECK(balance>=0),
        paused INTEGER NOT NULL DEFAULT 0, help_only INTEGER NOT NULL DEFAULT 0,
        energy_used INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS play_members(
        owner TEXT NOT NULL REFERENCES play_channels(owner) ON DELETE CASCADE,
        viewer TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        handle TEXT NOT NULL UNIQUE, coins INTEGER NOT NULL DEFAULT 0,
        joined INTEGER NOT NULL DEFAULT 0, reflected INTEGER NOT NULL DEFAULT 0,
        added INTEGER NOT NULL DEFAULT 0, forgiven INTEGER NOT NULL DEFAULT 0,
        next_invite REAL NOT NULL DEFAULT 0,
        PRIMARY KEY(owner,viewer));
    CREATE TABLE IF NOT EXISTS play_ledger(
        id INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL, viewer TEXT NOT NULL,
        round INTEGER NOT NULL, day TEXT NOT NULL, created REAL NOT NULL,
        kind TEXT NOT NULL, source TEXT NOT NULL, coins INTEGER NOT NULL, change INTEGER NOT NULL,
        UNIQUE(owner,viewer,kind,source),
        FOREIGN KEY(owner,viewer) REFERENCES play_members(owner,viewer) ON DELETE CASCADE);
    CREATE INDEX IF NOT EXISTS play_history ON play_ledger(owner,viewer,id);
    CREATE INDEX IF NOT EXISTS play_daily ON play_ledger(owner,viewer,day);
    CREATE TABLE IF NOT EXISTS play_invites(
        id TEXT PRIMARY KEY, owner TEXT NOT NULL, viewer TEXT NOT NULL,
        round INTEGER NOT NULL, expires REAL NOT NULL, status TEXT NOT NULL,
        target INTEGER NOT NULL, progress INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY(owner,viewer) REFERENCES play_members(owner,viewer) ON DELETE CASCADE);
    CREATE TABLE IF NOT EXISTS play_steps(
        invite TEXT NOT NULL REFERENCES play_invites(id) ON DELETE CASCADE,
        contribution INTEGER PRIMARY KEY REFERENCES community_contributions(id) ON DELETE CASCADE,
        reps INTEGER NOT NULL);
    CREATE UNIQUE INDEX IF NOT EXISTS play_active ON play_invites(owner,viewer)
        WHERE status IN ('invited','active');
    CREATE INDEX IF NOT EXISTS play_round ON play_invites(owner,round,viewer);
    CREATE TABLE IF NOT EXISTS play_requests(
        owner TEXT NOT NULL REFERENCES play_channels(owner) ON DELETE CASCADE,
        actor TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        request_id TEXT NOT NULL, command TEXT NOT NULL, result TEXT NOT NULL,
        PRIMARY KEY(owner,actor,request_id));
    """)


def ensure_member(db, owner, viewer):
    db.execute('INSERT OR IGNORE INTO play_members(owner,viewer,handle) VALUES(?,?,?)',
               (owner, viewer, secrets.token_urlsafe(16)))
    return db.execute('SELECT * FROM play_members WHERE owner=? AND viewer=?', (owner, viewer)).fetchone()


def earned(db, owner, viewer, day):
    return db.execute("""SELECT COALESCE(SUM(coins),0) FROM play_ledger
        WHERE owner=? AND viewer=? AND day=? AND kind IN ('earn','revoke')""",
        (owner, viewer, day)).fetchone()[0]


def post(db, channel, viewer, day, now, kind, source, coins=0, change=0):
    owner = channel['owner']
    db.execute("""INSERT INTO play_ledger(owner,viewer,round,day,created,kind,source,coins,change)
                  VALUES(?,?,?,?,?,?,?,?,?)""",
               (owner, viewer, channel['round'], day, now, kind, source, coins, change))
    db.execute("""UPDATE play_members SET coins=coins+?, added=added+?, forgiven=forgiven+?
                  WHERE owner=? AND viewer=?""", (coins, max(0, change), max(0, -change), owner, viewer))
    if change:
        db.execute('UPDATE play_channels SET balance=balance+? WHERE owner=?', (change, owner))


def history(db, owner, viewer, before, limit=20):
    rows = db.execute("""SELECT id,kind,created,coins,change,round FROM play_ledger
        WHERE owner=? AND viewer=? AND id<? ORDER BY id DESC LIMIT ?""",
        (owner, viewer, before or 2**63-1, limit+1)).fetchall()
    return {'entries': [dict(row) for row in rows[:limit]],
            'before': rows[limit-1]['id'] if len(rows)>limit else None}


def current(db, owner, viewer, round_id):
    return db.execute("""SELECT id,status,expires,progress,target FROM play_invites
        WHERE owner=? AND viewer=? AND round=? ORDER BY rowid DESC LIMIT 1""",
        (owner, viewer, round_id)).fetchone()


def expire(db, owner, now, cooldown):
    expired = db.execute("""SELECT viewer,expires FROM play_invites
        WHERE owner=? AND status='invited' AND expires<=?""", (owner, now)).fetchall()
    if expired:
        db.executemany('UPDATE play_members SET next_invite=? WHERE owner=? AND viewer=?',
                       [(row['expires']+cooldown, owner, row['viewer']) for row in expired])
        db.execute("""UPDATE play_invites SET status='expired'
            WHERE owner=? AND status='invited' AND expires<=?""", (owner, now))


def energy(db, channel, rules):
    # Derive energy from accepted host reps since this round started. No client-supplied energy.
    reps = db.execute("""SELECT COALESCE(SUM(reps),0) FROM broadcaster_rep_log
        WHERE user_id=? AND recorded>=?""", (channel['owner'], channel['started'])).fetchone()[0]
    opening = rules.opening_energy if channel['round']==1 else 0
    return max(0, opening + reps - channel['energy_used'])


def available(db, channel, rules):
    reserved = db.execute("SELECT COUNT(*) FROM play_invites WHERE owner=? AND status='invited'",
                          (channel['owner'],)).fetchone()[0]
    return max(0, energy(db, channel, rules) - reserved * rules.cost)


def snapshot(db, owner, viewer, now, cooldown):
    """Take a read transaction for routine refreshes. Recheck under a lock if a write is needed."""
    db.execute('BEGIN')
    ch = db.execute('SELECT * FROM play_channels WHERE owner=?', (owner,)).fetchone()
    member = viewer and db.execute('SELECT * FROM play_members WHERE owner=? AND viewer=?',
                                   (owner, viewer)).fetchone()
    if ch and (not viewer or member) and not db.execute(
            "SELECT 1 FROM play_invites WHERE owner=? AND status='invited' AND expires<=? LIMIT 1",
            (owner, now)).fetchone():
        return ch, member
    db.rollback()
    db.execute('BEGIN IMMEDIATE')
    if viewer and not db.execute('SELECT 1 FROM users WHERE id=?', (viewer,)).fetchone():
        raise PermissionError()
    if not db.execute('SELECT 1 FROM users WHERE id=?', (owner,)).fetchone():
        return None, None
    db.execute('INSERT OR IGNORE INTO play_channels(owner,started) VALUES(?,?)', (owner, now))
    expire(db, owner, now, cooldown)
    ch = db.execute('SELECT * FROM play_channels WHERE owner=?', (owner,)).fetchone()
    return ch, viewer and ensure_member(db, owner, viewer)
