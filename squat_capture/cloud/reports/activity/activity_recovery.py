"""Offline recovery of missing display names. Dry-run unless --apply and --backup are supplied."""
import argparse
import sqlite3
from contextlib import closing
from pathlib import Path

from squat_capture.cloud.reports.activity.activity_labels import LABELS
from squat_capture.cloud.storage.backup import backup
from squat_capture.cloud.integrations.twitch.eventsub.events import REDEMPTION
from squat_capture.cloud.integrations.twitch.renewals.subscription_rules import RESUBSCRIPTION, SUBSCRIPTION


def _evidence(db, uid):
    # Only exact event references or an unambiguous name for the same Twitch ID.
    # A point_redemption_usage timestamp is NOT an event identifier.
    for key, amount, created, viewer in db.execute("""
        SELECT r.event_key,r.amount,r.created,f.viewer FROM fries_alerts f
        JOIN event_receipts r USING(user_id,event_key)
        WHERE r.user_id=? AND r.kind=? AND r.amount=-f.removed AND r.amount<0 AND f.created=r.created
    """, (uid, REDEMPTION)):
        yield key, REDEMPTION, amount, created, viewer, None, 'fries_alert'
    for key, kind, created, viewer, identity in db.execute("""
        SELECT r.event_key,r.kind,r.created,MIN(v.viewer),s.viewer_id FROM subscription_notices s
        JOIN event_receipts r USING(user_id,event_key)
        JOIN support_receipt_viewers v ON v.user_id=s.user_id AND v.viewer_key='twitch:'||s.viewer_id
        WHERE r.user_id=? AND r.kind=s.kind AND s.kind IN (?,?) AND r.amount=0 AND s.paired=1
        GROUP BY r.event_key HAVING COUNT(DISTINCT v.viewer)=1
    """, (uid, SUBSCRIPTION, RESUBSCRIPTION)):
        if identity and identity.isdecimal():
            yield key, kind, 0, created, viewer, identity, 'subscriber_id'


def recover(source, target, uid, *, apply=False, destination=None):
    source, target = Path(source).resolve(), Path(target).resolve()
    if source == target or not uid or (apply and not destination):
        raise ValueError('Use separate databases, an account ID and a fresh backup path for apply.')
    counts = {}
    with closing(sqlite3.connect(source.as_uri()+'?mode=ro', uri=True)) as old, closing(
            sqlite3.connect(target.as_uri()+('?mode=rw' if apply else '?mode=ro'), uri=True)) as db, db:
        old.execute('BEGIN')
        db.execute('PRAGMA foreign_keys=ON')
        db.execute('BEGIN IMMEDIATE' if apply else 'BEGIN')
        account = 'SELECT login FROM users WHERE id=?'
        owner = old.execute(account, (uid,)).fetchone()
        if not owner or owner != db.execute(account, (uid,)).fetchone():
            raise ValueError('Channel mismatch')
        if apply:
            backup(target, destination)
        for key, kind, amount, created, viewer, identity, evidence in _evidence(old, uid):
            if not viewer or viewer.strip().casefold() in ('', 'viewer', 'unknown', 'anonymous'):
                continue
            match = db.execute("""SELECT s.viewer_id,s.paired FROM event_receipts r
                LEFT JOIN subscription_notices s USING(user_id,event_key)
                LEFT JOIN event_activity a USING(user_id,event_key)
                LEFT JOIN support_receipt_viewers v USING(user_id,event_key)
                LEFT JOIN challenges c USING(user_id,event_key)
                LEFT JOIN fries_alerts f USING(user_id,event_key)
                WHERE r.user_id=? AND r.event_key=? AND r.kind=? AND r.amount=? AND r.created=?
                AND a.event_key IS NULL AND v.event_key IS NULL AND c.event_key IS NULL AND f.event_key IS NULL
                """, (uid,key,kind,amount,created)).fetchone()
            if not match or (identity and match != (identity, 1)):
                continue
            counts[evidence] = counts.get(evidence, 0) + 1
            if apply:
                fries = kind == REDEMPTION
                db.execute("""INSERT INTO event_activity
                    (user_id,event_key,viewer,label,explanation,twitch_id,reward_kind,restored_from)
                    VALUES(?,?,?,?,?,?,?,?)""", (uid,key,viewer.strip()[:100],
                    'Feed the cat' if fries else LABELS[kind],
                    'Rule details not recorded' if fries else 'Paired subscription notification',
                    identity, 'fries' if fries else None, evidence))
    return counts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source')
    parser.add_argument('target')
    parser.add_argument('uid')
    parser.add_argument('--apply', action='store_true')
    parser.add_argument('--backup', dest='destination')
    args = parser.parse_args()
    print('Restored' if args.apply else 'Eligible', recover(**vars(args)))


if __name__ == '__main__':
    main()
