"""Read-only, share-safe projection of settled contributions and performed reps."""
import json
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from heapq import merge

from squat_capture.cloud.reports.activity.activity_queries import set_query
from squat_capture.cloud.reports.leaderboard.ranking_details import contribution_kind, contribution_quantity
from squat_capture.cloud.reports.shared.receipt_identity import PAGE_SIZE, avatar_key, contribution_reference
from squat_capture.cloud.reports.shared.receipt_queries import report_receipts
from squat_capture.cloud.reports.shared.supporter_details import KINDS


def _receipts(db, uid, bounds):
    sql, args = report_receipts(uid, bounds)
    return db.execute("""SELECT e.receipt_row AS sort_id,e.created,e.event_key,e.amount,e.kind,
        e.name,e.twitch_id,e.quantity,l.facts,0 AS workout FROM (""" + sql + """) e
        LEFT JOIN activity_ledger l ON l.user_id=? AND l.event_key=e.event_key
        WHERE e.amount<>0 AND e.kind<>'manual-adjustment'
        ORDER BY e.created DESC,e.receipt_row DESC""", (*args, uid))


def _system(db, uid, bounds):
    dates = ' AND l.created>=? AND l.created<?' if bounds else ''
    return db.execute("""SELECT l.seq AS sort_id,l.created,s.event_id,s.kind,s.label,
                         l.owed_after-l.owed_before AS amount,-1 AS workout
                         FROM seasonal_events s JOIN activity_ledger l ON s.ledger_seq=l.seq
                         WHERE s.user_id=? AND l.user_id=s.user_id AND s.status='applied'""" + dates +
                      ' ORDER BY l.created DESC,l.seq DESC', (uid, *bounds))


def _sets(db, uid, bounds):
    # History numbers sets per day. Merge the selected portions at their latest
    # rep, keeping unlinked legacy reps separate by day instead of inventing sets.
    return db.execute("""WITH parts AS (""" + set_query(bounds) + """),
        combined AS (SELECT *,SUM(reps) OVER w AS selected,
            ROW_NUMBER() OVER (w ORDER BY created DESC) AS latest
            FROM parts WINDOW w AS (PARTITION BY challenge_seq,
                CASE WHEN challenge_seq IS NULL THEN day END))
        SELECT *,first_log AS sort_id,1 AS workout FROM combined WHERE latest=1
        ORDER BY created DESC,first_log DESC""", (uid, *bounds, uid))


def _reward(row, name, anonymous, profiles):
    kind = contribution_kind(row)
    facts = json.loads(row['facts']) if row['facts'] else {}
    quantity = contribution_quantity(kind, row, facts)
    if kind in ('points', 'fries'):
        recorded = str(facts.get('quantity') or row['quantity'] or '')
        if recorded.isdecimal() and len(recorded) <= 8 and int(recorded) > 0:
            quantity = int(recorded)
    if KINDS.get(row['kind']) == 'resub':
        kind = 'resub'
    identity = None if anonymous else avatar_key(row['kind'], name, row['twitch_id'])
    # Never serialize raw labels, notes, monetary amounts, or account identifiers.
    entry = dict(key='reward:' + row['event_key'], viewer=name, anonymous=anonymous,
                 twitch=bool(identity and identity.isdecimal()), kind=kind, quantity=quantity)
    if identity:
        profiles.setdefault(identity, []).append(entry)
    return entry


def _workout(row, login):
    seq = row['challenge_seq']
    return dict(key='workout:' + (str(seq) if seq is not None else row['day']),
                viewer=login, streamer=True, twitch=True, kind='set',
                number=row['ordinal'] if seq is not None else None,
                complete=row['status'] == 'completed',
                partial=bool(row['accepted'] and row['accepted'] > row['selected']))


def _trends(buckets, start, end, hourly):
    start = start or min(buckets, default=end)
    span = 12 if hourly else max(1, end - start + 1)
    size = min(span, 14)
    series = {key: [0] * size for key in ('added', 'completed', 'forgiven')}
    if any(v['system'] for v in buckets.values()):
        series['system'] = [0] * size
    for bucket, values in buckets.items():
        slot = bucket if hourly else min(size - 1, (bucket - start) * size // span)
        for key, value in values.items():
            series[key][slot] += value
    series['net'] = [a - c - f for a, c, f in zip(series['added'], series['completed'], series['forgiven'])]
    if 'system' in series:
        series['net'] = [a+b for a,b in zip(series['net'], series['system'])]
    return series


def board_activity(db, uid, zone, today, bounds, search, category, offset):
    login = db.execute('SELECT login FROM users WHERE id=?', (uid,)).fetchone()[0]
    query = search.strip().lstrip('@').casefold()
    profiles, entries, supporters = {}, [], set()
    buckets = defaultdict(Counter)
    total = 0

    def local(ts):
        return datetime.fromtimestamp(ts, zone)

    start = local(bounds[0]).date() if bounds else None
    end = min(today, local(bounds[1]).date() - timedelta(days=1)) if bounds else today
    hourly = start == end

    def bucket(ts):
        return local(ts).hour // 2 if hourly else local(ts).date().toordinal()

    db.create_function('activity_day', 1, lambda ts: local(ts).date().isoformat(), deterministic=True)
    workouts = ()
    deducted = None
    if query in login.casefold():
        workouts = _sets(db, uid, bounds)
        dates = ' AND recorded>=? AND recorded<?' if bounds else ''
        db.create_function('activity_bucket', 1, bucket, deterministic=True)
        for slot, reps in db.execute('SELECT activity_bucket(recorded),SUM(reps) FROM broadcaster_rep_log '
                                     'WHERE user_id=? AND reps>0' + dates + ' GROUP BY 1', (uid, *bounds)):
            buckets[slot]['completed'] += reps
        # Older logs may predate the balance ledger. Never infer missing deductions.
        tracked, reduction = db.execute('SELECT SUM(completed), SUM(owed_before-owed_after) FROM activity_ledger '
                                       "WHERE user_id=? AND kind='workout'" + dates.replace('recorded','created'),
                                       (uid, *bounds)).fetchone()
        if tracked == sum(values['completed'] for values in buckets.values()):
            deducted = reduction

    # Scan the selected period once for all cards. Only hydrate the requested page.
    for row in merge(_receipts(db, uid, bounds), workouts, _system(db, uid, bounds), reverse=True,
                     key=lambda r: (r['created'], r['workout'], r['sort_id'])):
        if row['workout'] == -1:
            if query not in 'exerfries / system':
                continue
            amount, group = row['amount'], 'system'
            buckets[bucket(row['created'])][group] += amount
        elif row['workout']:
            group, amount = 'completed', -row['selected']
        else:
            name = (row['name'] or '').strip()
            anonymous = name.casefold() in ('', 'viewer', 'anonymous', 'unknown')
            if anonymous:
                name = 'Anonymous' if name.casefold() == 'anonymous' else 'Unknown'
            if query not in name.casefold():
                continue
            if not anonymous:
                supporters.add(contribution_reference(uid, row['kind'], name, row['twitch_id']))
            amount = row['amount']
            group = 'added' if amount > 0 else 'forgiven'
            buckets[bucket(row['created'])][group] += abs(amount)
        if category != 'all' and category != group:
            continue
        if offset <= total < offset + PAGE_SIZE:
            if group == 'system':
                entry = dict(key='system:'+row['event_id'], viewer='Exerfries', kind=row['kind'],
                             system=True, label=row['label'], twitch=False)
            else:
                entry = _workout(row, login) if row['workout'] else _reward(row, name, anonymous, profiles)
            # resolve_profiles fills in avatars on these same objects after the query.
            entry.update(day=local(row['created']).date().isoformat(),
                         created=int(row['created']), amount=amount, category=group)
            entries.append(entry)
        total += 1
    trends = _trends(buckets, start.toordinal() if start else None, end.toordinal(), hourly)
    summary = dict(supporters=len(supporters), trends=trends, deducted=deducted,
                   **{key: sum(values) for key, values in trends.items()})
    return dict(entries=entries, total=total, timezone=str(zone), today=today.isoformat(), summary=summary), profiles
