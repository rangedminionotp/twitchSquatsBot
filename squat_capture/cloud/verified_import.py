"""Single-use repair of verified imported redemption identities. No event replay."""
from contextlib import closing
import hashlib
import json
import sqlite3
import time
from urllib.parse import urlencode

from squat_capture.cloud.backup import backup
from squat_capture.cloud.events import REDEMPTION
from squat_capture.cloud.oauth import json_request
from squat_capture.cloud.ranking import ranking

# Pin the complete ordered batch including owner, keys, amounts, both timestamps,
# viewer IDs and independently checked display names. No identities in source.
PIN = '855a461dcd1d47cbb7d926bdf94b70547c85d2c025244bdb86d089c0cad03c44'
WINDOW = (1796976000, 1797235200)


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def lookup(settings, ids):
    grant = json_request('https://id.twitch.tv/oauth2/token', data={
        'client_id': settings.client_id, 'client_secret': settings.client_secret,
        'grant_type': 'client_credentials'}, timeout=6)
    headers = {'Client-Id': settings.client_id, 'Authorization': 'Bearer '+grant['access_token']}
    response = json_request('https://api.twitch.tv/helix/users?' +
                            urlencode([('id', i) for i in sorted(ids)]), headers=headers, timeout=6)
    return {p['id']: p['display_name'] for p in response['data']}


def rows(db, uid):
    # Both original SQLite writes were in one serialized transaction, exported
    # and imported in rowid order. Never attribute by nearest timestamp.
    events = db.execute("""SELECT event_key,amount,created FROM event_receipts
        WHERE user_id=? AND kind=? AND created>=? AND created<? ORDER BY rowid""",
        (uid, REDEMPTION, *WINDOW)).fetchall()
    usage = db.execute("""SELECT viewer_id,redeemed_at FROM point_redemption_usage
        WHERE user_id=? AND redeemed_at>=? AND redeemed_at<? ORDER BY rowid""",
        (uid, *WINDOW)).fetchall()
    paid = [e for e in events if e[1]]
    require(len(events) == 45 and len(paid) == len(usage) == 26, 'batch size')
    require(len({i for i, _ in usage}) == 7 and all(i.isdecimal() for i, _ in usage), 'id set')
    for e, (_, stamp) in zip(paid, usage, strict=True):
        require([r for r in events if abs(r[2]-stamp) < .25] == [e], 'ambiguous match')
    return [(*e, *u) for e, u in zip(paid, usage, strict=True)]


def restore(path, uid, get_names):
    dest = path.parent / 'backups' / 'before-feeder-identities-1216.sqlite3'
    if dest.exists():
        return 0
    with closing(sqlite3.connect(path.as_uri()+'?mode=rw', uri=True, timeout=4)) as db:
        db.row_factory = sqlite3.Row
        db.execute('PRAGMA foreign_keys=ON')
        expected = rows(db, uid)
        names = get_names({r[3] for r in expected})
        payload = [uid, [[*r, names[r[3]].casefold()] for r in expected]]
        require(hashlib.sha256(json.dumps(payload, separators=(',', ':')).encode()).hexdigest() == PIN,
                'snapshot mismatch')
        with db:
            db.execute('BEGIN IMMEDIATE')
            require(expected == rows(db, uid), 'changed batch')
            def account():
                return tuple(db.execute('SELECT owed,lifetime FROM users WHERE id=?', (uid,)).fetchone())
            before = account()
            require(not db.execute("SELECT 1 FROM stream_state WHERE user_id=? AND state='live'", (uid,)).fetchone(),
                    'live stream')
            inserts = []
            for key, amount, _, viewer_id, _ in expected:
                if amount > 0:
                    anchor = db.execute('SELECT viewer FROM challenges WHERE user_id=? AND event_key=?',
                                        (uid,key)).fetchone()
                    require(anchor and anchor[0].casefold() == names[viewer_id].casefold(), 'anchor mismatch')
                    continue
                for table in ('event_activity', 'support_receipt_viewers', 'challenges', 'fries_alerts'):
                    require(not db.execute(f'SELECT 1 FROM {table} WHERE user_id=? AND event_key=?',
                                           (uid,key)).fetchone(), 'existing identity')
                inserts.append((uid,key,names[viewer_id],viewer_id))
            require(len(inserts) == 21, 'feed count')
            require(not db.execute("SELECT 1 FROM sqlite_master WHERE type='trigger' AND tbl_name='event_activity'").fetchone(),
                    'unexpected trigger')
            backup(path, dest)
            db.executemany("""INSERT INTO event_activity
                (user_id,event_key,viewer,twitch_id,label,explanation,reward_kind,restored_from)
                VALUES(?,?,?,?,'Feed the cat','Rule details not recorded','fries','verified_import_order')""", inserts)
            board, _ = ranking(db, uid, WINDOW, 'forgiven')
            require(board['total'] == 6 and board['ranked'] == 21 and not board['unattributed'], 'ranking')
            require(db.total_changes == 21 and account() == before and expected == rows(db,uid), 'invariants')
        return len(inserts)


def run(path):
    try:
        from squat_capture.cloud.settings import Settings
        settings = Settings.from_environment()
        if time.time() >= 1797494400 or not settings.community_owner_id:
            return
        result = restore(path, settings.community_owner_id, lambda ids: lookup(settings, ids))
        print('Feeder identity repair: committed rows', result)
    except Exception as exc:
        # Keep the existing service available and never log personal data or tokens.
        reason = str(exc) if type(exc) is ValueError and str(exc) in {
            'batch size', 'id set', 'ambiguous match', 'snapshot mismatch', 'changed batch',
            'live stream', 'anchor mismatch', 'existing identity', 'feed count', 'unexpected trigger',
            'ranking', 'invariants'} else type(exc).__name__
        print('Feeder identity repair skipped:', reason)
