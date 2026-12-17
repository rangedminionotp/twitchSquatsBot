"""One-off, pre-ledger subscriber report import. Never replay a live event."""
import hashlib
import os
import sqlite3
import time
from contextlib import closing
from urllib.parse import urlencode

from cryptography.fernet import Fernet

from squat_capture.cloud.account_repository import AccountRepository
from squat_capture.cloud.activity_audit import balance
from squat_capture.cloud.backup import backup
from squat_capture.cloud.oauth import json_request
from squat_capture.cloud.ranking import ranking
from squat_capture.cloud.receipt_queries import RECEIPTS

# Exact channel, report timestamp, login and independently verified Twitch ID.
TARGETS = (
    (1797213219, 'Prime resub', 'c68a0bcd2c03f2724e3949b05c4ff936f6b02d2befe0137d9d40b9c1dfff8c2b',
     '52b083950633ab7fdc3ccb14199fd284390c9fc0460445aed8957076273149b2'),
    (1797224140, 'Tier 1 sub', 'eea630a51b20c28d2fd456ec52231f22ab122974f84423756866b01714fa6817',
     '0ee7380b83177f277773ab5259c54c60d367ab233e327da4eeb6d851226ca5f7'),
)
MONTH = (1796112000, 1798790400)
DAY = (1797148800, 1797235200)


class Blocked(Exception):
    pass


def require(ok, reason):
    if not ok:
        raise Blocked(reason)


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def lookup(path, uid):
    require(digest(uid) == '827e2ace87e90c1d2f252b78d91f753464ff1e20c839f5ddc429d6ff5ac797c8', 'owner')
    # Return named columns to the account repository, without starting service workers.
    def connect():
        db = sqlite3.connect(path.as_uri()+'?mode=ro', uri=True)
        db.row_factory = sqlite3.Row
        return closing(db)
    accounts = AccountRepository(connect, Fernet(os.environ['CLOUD_ENCRYPTION_KEY']))
    _, credentials = accounts.credential_snapshot(uid)
    query = urlencode({'broadcaster_id': uid, 'first': 100})
    headers = {'Client-ID': os.environ['CLOUD_TWITCH_CLIENT_ID'],
               'Authorization': 'Bearer '+credentials['access_token']}
    return json_request('https://api.twitch.tv/helix/subscriptions?'+query, headers=headers, timeout=6)['data']


def verified(uid, subscribers):
    rows = []
    for stamp, label, login_pin, identity_pin in TARGETS:
        matches = [s for s in subscribers if digest(f"{uid}:{stamp}:{s['user_login']}") == login_pin]
        require(len(matches) == 1, 'subscriber')
        s = matches[0]
        login, identity = s['user_login'], s['user_id']
        require(s['broadcaster_id'] == uid and not s['is_gift'] and s['tier'] == '1000'
                and digest(f'{uid}:{stamp}:{login}:{identity}') == identity_pin, 'identity')
        rows.append((stamp, label, identity, s['user_name']))
    return rows


def reconcile(path, uid, subscribers):
    rows = verified(uid, subscribers)
    dest = path.parent / 'backups' / 'before-subscriber-report-1217.sqlite3'
    with closing(sqlite3.connect(path.as_uri()+'?mode=rw', uri=True, timeout=4)) as db, db:
        db.row_factory = sqlite3.Row
        db.execute('PRAGMA foreign_keys=ON')
        db.execute('BEGIN IMMEDIATE')
        def state():
            sync = db.execute('SELECT enabled FROM desktop_camera WHERE user_id=?', (uid,)).fetchone()
            return balance(db, uid), bool(sync and sync[0]), ranking(db, uid, MONTH, 'forgiven', public=True)[0]

        before = state()
        require(before[0] and before[0]['matches'] and before[0]['since'] > DAY[1], 'ledger')
        require(not before[1], 'sync on')
        require(not db.execute("SELECT 1 FROM stream_state WHERE user_id=? AND state='live'", (uid,)).fetchone(), 'live')
        require(not db.execute("""SELECT 1 FROM sqlite_master WHERE type='trigger'
                AND tbl_name IN ('event_receipts','event_activity','support_receipt_viewers')""").fetchone(), 'trigger')
        require(not db.execute("""SELECT 1 FROM event_receipts WHERE user_id=? AND created>=? AND created<?
                AND (kind LIKE '%sub%' OR amount>0)""", (uid, *DAY)).fetchone(), 'existing receipt')
        old = ranking(db, uid, MONTH)[0]
        require((old['total'], old['ranked'], old['unattributed']) == (8, 110, 0), 'baseline')
        require(not dest.exists(), 'previous attempt')
        backup(path, dest)
        for stamp, label, identity, name in rows:
            key = 'subscriber-report:' + digest(f'{uid}:{identity}:{stamp}')
            db.execute("""INSERT INTO event_receipts(user_id,event_key,kind,amount,created)
                          VALUES(?,?,'channel.subscribe',5,?)""", (uid,key,stamp))
            db.execute("""INSERT INTO support_receipt_viewers(user_id,event_key,viewer_key,viewer)
                          VALUES(?,?,?,?)""", (uid,key,'twitch:'+identity,name))
            db.execute("""INSERT INTO event_activity(user_id,event_key,viewer,twitch_id,label,explanation)
                          VALUES(?,?,?,?,?,?)""", (uid,key,name,identity,label+' · Manual',
                          'Twitch subscriber report · +5 for history and rankings only. No change to squats owed.'))

        board = ranking(db, uid, MONTH, public=True)[0]
        require(board['summary'] == {'supporters':10, 'squats':120}, 'month')
        day = ranking(db, uid, DAY, public=True)[0]
        require(day['summary'] == {'supporters':2, 'squats':10}, 'day')
        for stamp, label, identity, name in rows:
            for report in (day, board):
                require([p['breakdown'] for p in report['leaders'] if p['viewer']==name] ==
                        [[dict(kind='sub',quantity=1,squats=5,bonus=0)]], 'breakdown')
            entry, = db.execute(RECEIPTS+' AND r.created=?', (uid,stamp))
            require((entry['name'],entry['twitch_id'],entry['amount']) == (name,identity,5), 'history')
        require(not db.execute('PRAGMA foreign_key_check').fetchone(), 'integrity')
        require(state() == before and db.total_changes == 6, 'invariants')


def run(path):
    if time.time() >= 1797580800:
        return
    try:
        uid = os.environ.get('CLOUD_COMMUNITY_OWNER_ID','')
        reconcile(path, uid, lookup(path, uid))
        print('Subscriber report committed: two verified credits, balance unchanged, sync off')
    except Exception as exc:
        print('Subscriber report skipped:', str(exc) if type(exc) is Blocked else type(exc).__name__)
