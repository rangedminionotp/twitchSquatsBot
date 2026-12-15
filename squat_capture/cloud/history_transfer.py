"""Temporary pinned, owner-only transfer of existing history, without event replay."""
import hashlib
import json
import secrets
import time

from squat_capture.cloud.backup import backup
from squat_capture.cloud.store import calendar_starts

FIELDS = {
    'event_receipts':'event_key,kind,amount,created',
    'support_receipt_viewers':'event_key,viewer_key,viewer',
    'support_receipt_details':'event_key,quantity,currency',
    'subscription_notices':'event_key,kind,viewer_id,tier,notified_at,paired',
    'point_redemption_usage':'viewer_id,redeemed_at',
    'broadcaster_rep_log':'recorded,reps',
    'interaction_bindings':'kind,reward_id',
    'interaction_queue':'kind,viewer,completed_at,ends_at,progress',
}


def register(actions, settings, store):
    def transfer(uid, snapshot, apply):
        if (not uid or uid != settings.community_owner_id or time.time() > 1797304528
                or type(apply) is not bool or not isinstance(snapshot, str)
                or hashlib.sha256(snapshot.encode()).hexdigest() !=
                '63b3b17b2a02d816d35336f23d50fd23fdb7603d58a85e64662d8883c61fd881'):
            raise ValueError('Invalid transfer')
        data = json.loads(snapshot)
        if uid != data['id']:
            raise ValueError('Different account')
        with store.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            def one(sql):
                return db.execute(sql, (uid,)).fetchone()
            user = one('SELECT login,owed,lifetime FROM users WHERE id=?')
            if user['login'] != data['login'] or user['owed'] != data['owed'] or user['lifetime']:
                return {'blocked':'Profile changed', 'owed':user['owed'], 'completed':user['lifetime']}
            if one("SELECT 1 FROM stream_state WHERE user_id=? AND state='live'"):
                return {'blocked':'Live'}
            if one('SELECT 1 FROM listeners WHERE user_id=? AND enabled=1'):
                return {'blocked':'Listener active'}
            counts = {table:one(f'SELECT count(*) FROM {table} WHERE user_id=?')[0]
                      for table in (*FIELDS, 'challenges','reward_batches','capture_runs')}
            if any(counts.values()):
                return {'blocked':counts}
            if one('SELECT 1 FROM stream_sessions WHERE user_id=? AND completed<>0'):
                return {'blocked':'Existing completed streams'}
            if apply:
                folder = store.path.parent / 'backups'
                folder.mkdir(exist_ok=True)
                backup(store.path, folder / 'pre-owner-transfer-20261214.sqlite3')
            for table, fields in FIELDS.items():
                marks = ','.join('?' for _ in fields.split(','))
                db.executemany(f'INSERT INTO {table}(user_id,{fields}) VALUES(?,{marks})',
                               [(uid,*row) for row in data[table]])
            store.write_rules(db,uid,data['rules'])
            db.execute('INSERT INTO broadcaster_rep_limits(user_id,rep_limit,timezone) VALUES(?,?,?) '
                       'ON CONFLICT(user_id) DO UPDATE SET rep_limit=excluded.rep_limit,timezone=excluded.timezone',
                       (uid,*data['limit']))
            for row in data['streams']:
                db.execute('INSERT INTO stream_sessions(user_id,stream_id,started,completed,ended) VALUES(?,?,?,?,?) '
                           'ON CONFLICT(user_id,stream_id) DO UPDATE SET completed=excluded.completed,'
                           'ended=coalesce(stream_sessions.ended,excluded.ended)',(uid,*row))
            db.execute("UPDATE stream_state SET stream_id=(SELECT stream_id FROM stream_sessions WHERE user_id=? "
                       "ORDER BY started DESC LIMIT 1) WHERE user_id=? AND state='offline'", (uid,uid))
            for key,viewer,target,done,status,accepted,auto in data['runs']:
                if key.startswith('free:'):
                    key = 'free:' + secrets.token_urlsafe(32)
                seq = db.execute('INSERT INTO challenges(user_id,event_key,viewer,target,done) VALUES(?,?,?,?,?)',
                                 (uid,key,viewer,target,done)).lastrowid
                if status:
                    db.execute('INSERT INTO capture_runs(id,user_id,challenge_seq,status,accepted,auto_target) '
                               'VALUES(?,?,?,?,?,?)',(secrets.token_urlsafe(32),uid,seq,
                               'paused' if status=='active' else status,accepted,auto))
            db.execute('UPDATE users SET lifetime=?,onboarding_done=? WHERE id=?',
                       (data['lifetime'],data['onboarding_done'],uid))
            now = time.time()
            periods = calendar_starts(now,data['limit'][1])
            last = dict(one('SELECT started,completed,ended FROM stream_sessions WHERE user_id=? ORDER BY started DESC LIMIT 1'))
            result = dict(one('SELECT owed,lifetime FROM users WHERE id=?'))
            if (result['owed'] != user['owed'] or result['lifetime'] !=
                    one('SELECT sum(reps) FROM broadcaster_rep_log WHERE user_id=?')[0]
                    or db.execute('PRAGMA foreign_key_check').fetchone()):
                raise ValueError('Integrity check failed')
            result.update(ready=True,applied=apply,last=last['completed'],latest=store.latest_supporter(db,uid),
                          stream=store.stream_supporters(db,uid,last),events=len(data['event_receipts']),
                          monthly=store.supporters_between(db,uid,periods['monthly'],now),
                          weekly=store.supporters_between(db,uid,periods['weekly'],now))
            if not apply:
                db.rollback()
            return result
    actions.command('/api/owner-transfer', transfer, fields=('snapshot','apply'), max_body=65536)

