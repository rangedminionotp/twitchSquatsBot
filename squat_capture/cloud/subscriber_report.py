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
from squat_capture.cloud.schema import install_subscription_reports

# Exact channel, report timestamp, login and independently verified Twitch ID.
STAMP = 1796531524
MONTH = (1796112000, 1798790400)
DAY = (1796457600, 1796544000)
LOGIN = '47346f62dcf4dfda5effe684374f13312f74a963ff08e79bd849309414e82adf'
IDENTITY = 'a7e46b096a2a721ffdc817a39883a02303a29585be38affeddc1432804ccd4d5'
# Verified tenure at the time of each individual receipt, never streak or gift quantity.
TENURE = {
    1797224140: (1, 'eea630a51b20c28d2fd456ec52231f22ab122974f84423756866b01714fa6817'),
    1797213219: (22, 'c68a0bcd2c03f2724e3949b05c4ff936f6b02d2befe0137d9d40b9c1dfff8c2b'),
    1797137223: (1, 'c4c105be5318367f15c1b11a5eec78797599fa61e0d707e7cb0da6c1fd826aed'),
    1797069043: (1, '757acb5016ed7536edd3573b73e874bcc8afc1139cc25ca1ac8975f3800bb290'),
    1797057539: (9, '77eda0890a6b31fd546614e08e606adf794801f54a79375319678b9f186197c4'),
    1797053007: (30, '1db6b98c05724d334916b122e012485bfd2d356fb604c83883d729a18b86f93d'),
    1797051916: (12, '297eec6d825d3720439209b43b7aa690a83a8e7545f8a0a6b8f956ffebcffad8'),
    1797051329: (1, '35dc0a53906359cb7872168c7e3b43ea902818f997ad739e6769d0ebf6035c06'),
}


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


def reconcile(path, uid, subscribers):
    matches = [s for s in subscribers if digest(f"{uid}:{STAMP}:{s['user_login']}") == LOGIN]
    require(len(matches) == 1, 'subscriber')
    s = matches[0]
    name, identity = s['user_name'], s['user_id']
    require(s['broadcaster_id'] == uid and not s['is_gift'] and s['tier'] == '1000'
            and digest(f"{uid}:{STAMP}:{s['user_login']}:{identity}") == IDENTITY, 'identity')
    dest = path.parent / 'backups' / 'before-tenure-1217.sqlite3'
    with closing(sqlite3.connect(path.as_uri()+'?mode=rw', uri=True, timeout=4)) as db, db:
        db.row_factory = sqlite3.Row
        db.execute('PRAGMA foreign_keys=ON')
        db.execute('BEGIN IMMEDIATE')
        install_subscription_reports(db)
        def state():
            sync = db.execute('SELECT enabled FROM desktop_camera WHERE user_id=?', (uid,)).fetchone()
            return (balance(db, uid), bool(sync and sync[0]),
                    ranking(db, uid, MONTH, 'forgiven', public=True)[0],
                    ranking(db, uid, MONTH)[0])

        before = state()
        require(before[0] and before[0]['matches'] and before[0]['since'] > DAY[1], 'ledger')
        require(not before[1], 'sync on')
        require(not db.execute("SELECT 1 FROM stream_state WHERE user_id=? AND state='live'", (uid,)).fetchone(), 'live')
        require(not db.execute("""SELECT 1 FROM sqlite_master WHERE type='trigger'
                AND tbl_name IN ('subscription_tenure','subscription_credits')""").fetchone(), 'trigger')
        require(not db.execute("""SELECT 1 FROM event_receipts WHERE user_id=? AND created>=? AND created<?
                AND (kind LIKE '%sub%' OR amount>0)""", (uid, *DAY)).fetchone(), 'existing receipt')
        old = ranking(db, uid, MONTH, include_credits=True)[0]
        require((old['total'], old['ranked'], old['unattributed']) == (10, 120, 0), 'baseline')
        require(not dest.exists(), 'previous attempt')
        rows = db.execute(RECEIPTS + """ AND r.amount=5 AND r.kind IN
            ('channel.subscribe','channel.subscription.message','manual-prime-sub','manual-leaderboard-resub')
            AND r.created>=? AND r.created<?""", (uid, *MONTH)).fetchall()
        require(len(rows) == len(TENURE), 'count')
        updates = []
        for row in rows:
            stamp = int(row['created'])
            months, pin = TENURE[stamp]
            require(row['name'] and digest(f"{uid}:{stamp}:{row['name'].casefold()}") == pin, 'name')
            updates.append((uid, row['event_key'], months))
        backup(path, dest)
        db.executemany('INSERT INTO subscription_tenure(user_id,event_key,months) VALUES(?,?,?)', updates)
        key = 'report:' + digest(f'{uid}:{identity}:{STAMP}')
        db.execute("""INSERT INTO subscription_credits(user_id,event_key,created,twitch_id,viewer,label,amount,months)
                      VALUES(?,?,?,?,?,'Prime resub · Manual',5,5)""", (uid,key,STAMP,identity,name))
        for bounds, count, total in ((DAY,1,5),(MONTH,11,125)):
            board = ranking(db, uid, bounds, public=True, include_credits=True)[0]
            require(board['summary'] == {'supporters':count, 'squats':total}, 'summary')
            require([p['breakdown'] for p in board['leaders'] if p['viewer']==name] ==
                    [[dict(kind='sub',quantity=1,squats=5,bonus=0,months=5)]], 'breakdown')
        require(not db.execute('PRAGMA foreign_key_check').fetchone(), 'integrity')
        require(state() == before and db.total_changes == 9, 'invariants')


def run(path):
    if time.time() >= 1797580800:
        return
    try:
        uid = os.environ.get('CLOUD_COMMUNITY_OWNER_ID','')
        reconcile(path, uid, lookup(path, uid))
        print('Tenure import committed. One reporting credit. Balance unchanged, sync off.')
    except Exception as exc:
        print('Tenure import skipped:', str(exc) if type(exc) is Blocked else type(exc).__name__)
