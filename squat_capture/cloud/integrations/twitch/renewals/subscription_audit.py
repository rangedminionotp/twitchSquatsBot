"""Compare membership changes with receipts. Findings never authorize a credit."""
import json
from collections import defaultdict

from squat_capture.cloud.reports.shared.receipt_identity import viewer_reference
from squat_capture.cloud.integrations.twitch.renewals.subscription_rules import SUBSCRIPTION, SUBSCRIPTION_PAIR_WINDOW_SECONDS

DAY = 86400
INTERVAL = 600
RETENTION = 7 * DAY
GRACE = 120


def subscription_records(db, uid, since):
    # Notices include zero-value batch progress and paired messages, but not gifted seats.
    # A manually verified report credit has no reliable tier.
    return db.execute("""
        SELECT s.viewer_id, s.tier, a.viewer, r.created, r.amount, t.months, s.paired
        FROM event_receipts r JOIN subscription_notices s USING(user_id,event_key)
        JOIN event_activity a USING(user_id,event_key)
        LEFT JOIN subscription_tenure t USING(user_id,event_key)
        WHERE r.user_id=? AND r.created>=? AND a.twitch_id=s.viewer_id
        UNION ALL
        SELECT twitch_id, NULL, viewer, created, amount, months, 0
        FROM visible_subscription_credits WHERE user_id=? AND created>=?
        ORDER BY created
    """, (uid, since, uid, since))


def _tenure_flags(rows, cutoff):
    """Tenure can also reflect gifts or multi-month plans. Never infer missed payments."""
    last = None
    unknown = 0
    for row in rows:
        months = row['months']
        if not months:
            # A paired zero is the second half of one already accounted-for notice.
            if not row['paired'] or row['amount']:
                unknown += 1
            continue
        if last and months > last + 1 + unknown and row['created'] >= cutoff:
            yield row, last
        if not last or months > last:
            last = months
            unknown = 0


def compare(uid, previous, current, records, now):
    """First complete scan establishes a baseline. Never infer a billing date."""
    old = json.loads(previous['members'])
    pending = json.loads(previous['pending'])
    checked = previous['checked']
    if checked is not None:
        for viewer, (tier, name, _) in current.items():
            if tier and old.get(viewer) != tier:
                pending.append(dict(id=viewer, tier=tier, viewer=name, seen=now,
                                    since=checked - SUBSCRIPTION_PAIR_WINDOW_SECONDS))

    by_viewer = defaultdict(list)
    findings = []

    def flag(reason, viewer, name, when, **details):
        findings.append(dict(reason=reason, viewer=name or 'Unknown', at=when,
                             viewer_ref=viewer_reference(uid, SUBSCRIPTION, name, viewer), **details))

    for row in records:
        by_viewer[row['viewer_id']].append(row)
    unmatched = []
    for item in pending:
        viewer = item['id']
        if now - item['seen'] > RETENTION or viewer not in current or current[viewer][0] != item['tier']:
            continue
        if any(r['created'] >= item['since'] and r['tier'] in (None, item['tier'])
               for r in by_viewer[viewer]):
            continue
        unmatched.append(item)
        if now - item['seen'] >= GRACE:
            flag('missing', viewer, item['viewer'], item['seen'])

    cutoff = max(previous['started'] or now, now - RETENTION)
    for viewer, rows in by_viewer.items():
        for row, last in _tenure_flags(rows, cutoff):
            flag('tenure', viewer, row['viewer'], row['created'], previous=last, months=row['months'])
        credits = [r for r in rows if r['amount'] > 0]
        for index, row in enumerate(credits):
            if row['created'] < cutoff:
                continue
            for i in range(index-1, -1, -1):
                other = credits[i]
                if row['created'] - other['created'] > DAY:
                    break
                if any(row[k] and other[k] and row[k] != other[k] for k in ('tier', 'months')):
                    continue
                flag('duplicate', viewer, row['viewer'], row['created'])
                break
            if row['tier'] and viewer not in current and now - row['created'] >= SUBSCRIPTION_PAIR_WINDOW_SECONDS:
                flag('unconfirmed', viewer, row['viewer'], row['created'])
    return unmatched, sorted(findings, key=lambda item: item['at'], reverse=True)


def save_snapshot(db, uid, state, current, now):
    start = state['started'] or now
    # Limit tenure context to this listening session and at most four prior months.
    since = max(start, now - RETENTION - 120 * DAY)
    pending, findings = compare(uid, state, current, subscription_records(db, uid, since), now)
    members = {viewer: tier for viewer, (tier, _, _) in current.items() if tier}
    logins = {login:viewer for viewer, (tier, _, login) in current.items() if tier and login}
    db.execute("""UPDATE subscription_checks SET logins=?, started=?, checked=?, failed=0,error_code='',
                  members=?, pending=?, findings=? WHERE user_id=? AND attempted=?""",
               (json.dumps(logins), start, now, json.dumps(members), json.dumps(pending), json.dumps(findings), uid, now))


def subscription_status(db, uid, now):
    row = db.execute('SELECT checked,attempted,failed,error_code,findings,pending,badge_status FROM subscription_checks WHERE user_id=?',
                     (uid,)).fetchone()
    if row is not None:
        findings = json.loads(row['findings'])
        return dict(checked=row['checked'], failed=bool(row['failed']),
                    error=row['error_code'], badge_status=row['badge_status'],
                    waiting=any(item['seen'] == row['checked'] for item in json.loads(row['pending'])),
                    stale=now - (row['checked'] or row['attempted']) > 2 * INTERVAL,
                    count=len(findings), findings=findings[:25])
