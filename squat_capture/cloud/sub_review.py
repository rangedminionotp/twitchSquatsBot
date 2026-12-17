"""One-time owner-only reconciliation of a verified legacy subscription pair."""
import hashlib
import json
import os
import sqlite3
import time
from contextlib import closing
from squat_capture.cloud.backup import backup
from squat_capture.cloud.ranking import ranking
from squat_capture.cloud.activity_audit import balance
from squat_capture.cloud.receipt_queries import RECEIPTS
def guard(ok,msg):
    if not ok: raise ValueError(msg)
def check(path,uid,apply=False):
    dest=path.parent/'backups'/'before-sub-review-20261217.sqlite3'
    with closing(sqlite3.connect(path.as_uri()+('?mode=rw' if apply else '?mode=ro'),uri=True,timeout=3)) as db, db:
        db.row_factory=sqlite3.Row
        q=db.execute
        q('PRAGMA foreign_keys=ON')
        q('BEGIN IMMEDIATE' if apply else 'BEGIN')
        guard(uid and uid.isdecimal(),'owner')
        def state():
            return (tuple(q("SELECT owed,lifetime FROM users WHERE id=?",(uid,)).fetchone()),balance(db,uid),[tuple(r) for r in q('SELECT * FROM listeners WHERE user_id=?',(uid,))])
        pre=state()
        guard(not dest.exists(),'previous attempt')
        guard(pre[1] and pre[1]['matches'],'audit')
        guard(not q("SELECT 1 FROM stream_state WHERE user_id=? AND state='live'",(uid,)).fetchone(),'live')
        guard(not q("SELECT 1 FROM sqlite_master WHERE type='trigger' AND tbl_name IN ('event_receipts','event_activity','support_receipt_viewers')").fetchone(),'trigger')
        a,b=q("""SELECT r.user_id,r.event_key,r.kind,r.amount,r.created,v.viewer_key,v.viewer FROM event_receipts r LEFT JOIN support_receipt_viewers v USING(user_id,event_key)
        WHERE r.user_id=? AND r.created IN (?,?) ORDER BY r.created""",(uid,1797051916.0361912,1797053007.1286795)).fetchall()
        for row,pin in zip((a,b),('190ce78d602e811d08a1beb99f30f1a448eb027ce397da4e51632267c31c0063','4e4b1d449182ccca686cbd7089fed7bcc9057e5762219654c60a47324f27eafe')):
            guard(hashlib.sha256(json.dumps(list(row)).encode()).hexdigest()==pin,'snapshot')
        k,m=a[1],b[1]
        for table in ('event_activity','activity_ledger','challenges','subscription_notices','fries_alerts','support_receipt_details'):
            guard(not q('SELECT 1 FROM '+table+' WHERE user_id=? AND event_key IN (?,?)',(uid,k,m)).fetchone(),table)
        dec=(1796112000,1798790400)
        def ranks():
            result=[ranking(db,uid,dec,metric,public=True)[0] for metric in ('added','forgiven')]
            # The recovered subscription now uses a Twitch ID instead of a manual
            # reference. Compare every public field, including category totals.
            for board in result:
                for leader in board['leaders']:
                    leader.pop('viewer_ref')
            return result
        boards=ranks()
        def summary():
            r=ranking(db,uid,dec)[0]
            return r['total'],r['ranked'],r['unattributed']
        guard(summary()==(8,110,5),'totals')
        if not apply: return
        backup(path,dest)
        v,name=b[5],b[6]
        q("INSERT INTO support_receipt_viewers(user_id,event_key,viewer_key,viewer) VALUES(?,?,?,?)",(uid,k,v,name))
        q("UPDATE event_receipts SET amount=0 WHERE user_id=? AND event_key=? AND kind='manual-leaderboard-resub' AND amount=5",(uid,m))
        q("""INSERT INTO event_activity(user_id,event_key,viewer,label,explanation,restored_from) VALUES(?,?,?,?,?,?)""",(uid,k,name,'Subscription','Likely match from Twitch subscriber report (Dec 11, 21:05:15 PT). Original reward +5.','subscriber_report_time'))
        q("""INSERT INTO event_activity(user_id,event_key,viewer,label,explanation) VALUES(?,?,?,?,?)""",(uid,m,name,'Resub - Manual','Duplicate of the 21:05:16 PT subscription. Original manual +5 excluded from stats. Balance unchanged.'))
        guard(db.total_changes==4 and state()==pre,'invariants')
        guard(summary()==(8,110,0) and ranks()==boards,'ranking')
        details=[(x['name'],x['amount']) for x in q(RECEIPTS+' AND r.event_key IN (?,?) ORDER BY r.created',(uid,k,m))]
        guard(details==[(name,5),(name,0)] and not q('PRAGMA foreign_key_check').fetchone(),'integrity')
        final=summary()
    return final


def run(path):
    if time.time() >= 1797580800:
        return
    try:
        uid=os.environ.get('CLOUD_COMMUNITY_OWNER_ID','')
        check(path,uid)
        print('Legacy subscription review: checks passed')
        check(path,uid,True)
        print('Legacy subscription review: committed, both boards and balance verified')
    except Exception as exc:
        # Keep the service available. Never log identities, balances or database content.
        print('Legacy subscription review skipped:',type(exc).__name__,
              str(exc) if type(exc) is ValueError and str(exc) in {
                  'owner','previous attempt','audit','live','trigger','snapshot','totals',
                  'invariants','ranking','integrity'} else '')
