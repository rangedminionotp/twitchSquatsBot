"""Per-channel presentation, setup progress and calendar reports."""
from datetime import datetime
import json
import time
from zoneinfo import ZoneInfo

from squat_capture.cloud.rep_rules import ChallengeConflict


DEFAULT_THEME = dict(palette='classic', font='system', compact=False, mascot=True, leaders=True)
ADVANCED = {'midnight', 'orchid', 'arcade'}


def install(db):
    db.executescript("""
        CREATE TABLE IF NOT EXISTS studio (
            user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            theme TEXT, chat INTEGER NOT NULL DEFAULT 0,
            setup INTEGER DEFAULT 0, chat_status TEXT DEFAULT 'off');
        CREATE TABLE IF NOT EXISTS memberships (
            user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            granted INTEGER NOT NULL DEFAULT 0, customer TEXT UNIQUE,
            paid_until REAL NOT NULL DEFAULT 0);
    """)


def is_pro(db, uid):
    row = db.execute('SELECT granted,paid_until FROM memberships WHERE user_id=?',(uid,)).fetchone()
    return bool(row and (row[0] or row[1]>time.time()))


def read_theme(db, uid):
    row = db.execute('SELECT theme FROM studio WHERE user_id=?',(uid,)).fetchone()
    theme = json.loads(row[0]) if row and row[0] else DEFAULT_THEME.copy()
    if theme['palette'] in ADVANCED and not is_pro(db, uid):
        theme['palette'] = 'classic'
    return theme


class Studio:
    def __init__(self, store):
        self.store = store

    def register(self, actions):
        actions.command('/api/studio/theme', self.save, fields=('theme',))
        actions.command('/api/studio/setup', self.setup, fields=('done',))
        actions.command('/api/studio/history', self.history, fields=('year',))

    def public(self, uid):
        with self.store.connection() as db:
            row = db.execute('SELECT chat,chat_status,setup FROM studio WHERE user_id=?',(uid,)).fetchone()
            return {'theme':read_theme(db,uid), 'setup':bool(row and row[2]),
                    'chat':bool(row and row[0]), 'chat_status':row[1] if row else 'off'}

    def setup(self, uid, done):
        if type(done) is not bool:
            raise ValueError()
        with self.store.connection() as db:
            db.execute('INSERT INTO studio(user_id,setup) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET setup=excluded.setup',
                       (uid, done))
        return {'done':done}

    def save(self, uid, theme):
        if (not isinstance(theme,dict) or theme.keys()!=DEFAULT_THEME.keys()
                or theme['palette'] not in ('classic','mint','peach',*ADVANCED)
                or theme['font'] not in ('system','mono','rounded')
                or any(type(theme[k]) is not bool for k in ('compact','mascot','leaders'))):
            raise ValueError()
        with self.store.connection(notify_uid=uid) as db:
            db.execute('BEGIN IMMEDIATE')
            if theme['palette'] in ADVANCED and not is_pro(db,uid):
                raise ChallengeConflict('This palette requires Pro.')
            db.execute('INSERT INTO studio(user_id,theme) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET theme=excluded.theme',
                       (uid,json.dumps(theme)))
        return {'theme':theme}

    def history(self, uid, year):
        if type(year) is not int or not 2000 <= year <= 2100:
            raise ValueError()
        with self.store.connection() as db:
            db.execute('BEGIN')
            row = db.execute('SELECT timezone FROM broadcaster_rep_limits WHERE user_id=?',(uid,)).fetchone()
            zone = ZoneInfo((row and row[0]) or 'UTC')
            bounds = [datetime(year+i//12, i%12+1, 1, tzinfo=zone).timestamp() for i in range(13)]
            months = []
            for i in range(12):
                args = (uid,bounds[i],bounds[i+1])
                completed = db.execute("""SELECT COALESCE(SUM(reps),0) FROM broadcaster_rep_log
                    WHERE user_id=? AND recorded>=? AND recorded<?""",args).fetchone()[0]
                support = db.execute("""SELECT COALESCE(SUM(MAX(amount,0)),0) AS added,
                    COALESCE(SUM(MAX(-amount,0)),0) AS forgiven FROM event_receipts
                    WHERE user_id=? AND created>=? AND created<?""",args).fetchone()
                months.append({'completed':completed, **dict(support)})
            args = (uid,bounds[0],bounds[-1])
            contributors = db.execute("""SELECT COUNT(DISTINCT viewer_key) FROM support_receipt_viewers
                JOIN event_receipts USING(user_id,event_key) WHERE user_id=? AND created>=? AND created<? AND amount>0""",
                                      args).fetchone()[0]
            streams = db.execute("""SELECT COUNT(*) FROM stream_sessions WHERE user_id=?
                AND unixepoch(started)>=? AND unixepoch(started)<?""",args).fetchone()[0]
            return {'year':year,'timezone':str(zone),'months':months,'streams':streams,'contributors':contributors,
                    'leaders':self.store.supporters_between(db,uid,bounds[0],bounds[-1]-.000001),
                    **{key:sum(m[key] for m in months) for key in ('completed','added','forgiven')}}
