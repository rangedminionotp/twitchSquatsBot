"""SQLite timeline, workout grouping and reconciliation under one read snapshot."""
import time
from datetime import datetime

from squat_capture.cloud.reports.activity import activity_audit
from squat_capture.cloud.reports.shared.calendar_periods import report_zone
from squat_capture.cloud.integrations.twitch.eventsub.events import GIFT, CHEER, REDEMPTION
from squat_capture.cloud.reports.leaderboard.ranking import ranking
from squat_capture.cloud.reports.shared.receipt_identity import PAGE_SIZE, contribution_reference
from squat_capture.cloud.reports.shared.receipt_queries import RESULTS, activity_bounds, report_receipts
from squat_capture.cloud.integrations.twitch.renewals.subscription_audit import subscription_status
from squat_capture.cloud.integrations.twitch.renewals.renewal_review import review_status
from squat_capture.cloud.integrations.twitch.renewals.subscription_rules import SUBSCRIPTION, RESUBSCRIPTION

EVENT_TYPES = {'subs': (SUBSCRIPTION, RESUBSCRIPTION, 'manual-prime-sub', 'manual-leaderboard-resub'),
               'gifts': (GIFT,), 'bits': (CHEER,),
               'points': (REDEMPTION,), 'tips': ('streamlabs', 'streamelements')}
FILTER_KEYS = EVENT_TYPES.keys() | RESULTS.keys() | {'manual', 'sets'}


def _activity_filter(value):
    """Match any selected action and any selected result, before pagination."""
    if value == 'all':
        return '', [], True
    keys = [value] if isinstance(value, str) else value
    if (not isinstance(keys, list) or not 1 <= len(keys) <= len(FILTER_KEYS) or
            any(not isinstance(key, str) or key not in FILTER_KEYS for key in keys)):
        raise ValueError('Invalid activity filter')
    kinds = [kind for key, types in EVENT_TYPES.items() if key in keys for kind in types]
    actions = []
    if kinds:
        actions.append('r.kind IN (' + ','.join('?' for _ in kinds) + ')')
    if 'manual' in keys:
        actions.append("r.kind LIKE 'manual-%'")
    results = [condition for key, condition in RESULTS.items() if key in keys]
    if 'sets' in keys and not actions:
        actions.append('0')
    return (''.join(' AND (' + ' OR '.join(group) + ')' for group in (actions, results) if group),
            kinds, 'sets' in keys and not results)


def _timeline(uid, bounds, conditions, kinds):
    # Manual edits belong only to Activity. They never count as rewards in Wrapped or rankings.
    dates = ' AND r.created>=? AND r.created<?' if bounds else ''
    receipts, args = report_receipts(uid, bounds)
    sql = """SELECT * FROM (
        SELECT e.*,l.owed_before,l.owed_after,l.facts FROM (""" + receipts + """) e
        LEFT JOIN activity_ledger l ON l.user_id=? AND l.event_key=e.event_key
        UNION ALL
        SELECT -2*seq,'adjustment:'||seq,r.created,COALESCE(s.kind,'manual-adjustment'),owed_after-owed_before,
               s.label,s.explanation,NULL AS name,NULL AS quantity,NULL AS currency,
               NULL AS reward_kind,NULL AS twitch_id,NULL AS paired,NULL AS target,NULL AS restored_from,
               NULL AS sub_months,0 AS report_only,
               owed_before,owed_after,NULL AS facts
        FROM activity_ledger r LEFT JOIN seasonal_events s ON s.ledger_seq=r.seq AND s.user_id=r.user_id
        WHERE r.user_id=? AND r.kind='adjustment'""" + dates + """
        ) r WHERE 1""" + conditions
    return sql, [*args, uid, uid, *bounds, *kinds]


def _reconcile(db, uid, bounds, sql, args):
    # One read snapshot, all pages. Compare displayed receipts and grouped workouts
    # with the underlying totals used by Wrapped, not the current page or top three.
    activity = dict(db.execute("""SELECT
        COALESCE(SUM(MAX(amount,0)),0) AS added,COALESCE(SUM(MAX(-amount,0)),0) AS forgiven,
        COUNT(*) FILTER (WHERE owed_before IS NULL AND NOT report_only) AS legacy,
        COUNT(*) FILTER (WHERE name IS NULL) AS missing_names,
        COUNT(*) FILTER (WHERE amount=0 AND NOT COALESCE(paired,0) AND NOT COALESCE(target,0)
                         AND COALESCE(explanation,'')='' AND kind NOT LIKE 'manual-%') AS unexplained
        FROM (""" + sql + ") WHERE receipt_row>0 OR report_only", args).fetchone())
    dates = ' AND created>=? AND created<?' if bounds else ''
    added, forgiven = db.execute("""SELECT COALESCE(SUM(MAX(amount,0)),0),COALESCE(SUM(MAX(-amount,0)),0)
        FROM event_receipts WHERE user_id=?""" + dates, (uid, *bounds)).fetchone()
    credits = db.execute("SELECT COALESCE(SUM(amount),0) FROM visible_subscription_credits WHERE user_id=?" + dates,
                         (uid, *bounds)).fetchone()[0]
    if credits:
        activity['report_only'] = credits
        added += credits
    completed = db.execute("SELECT COALESCE(SUM(reps),0) FROM broadcaster_rep_log WHERE user_id=?" +
                           (' AND recorded>=? AND recorded<?' if bounds else ''), (uid, *bounds)).fetchone()[0]
    activity['completed'] = db.execute("SELECT COALESCE(SUM(reps),0) FROM (" + set_query(bounds) + ")",
                                       (uid, *bounds, uid)).fetchone()[0]
    activity['matches'] = (added, forgiven, completed) == (activity['added'],activity['forgiven'],activity['completed'])
    for metric in ('added', 'forgiven'):
        board, _ = ranking(db, uid, bounds, metric, limit=0, include_credits=True)
        activity[metric+'_ranked'] = board['ranked']
        activity[metric+'_unknown'] = board['unattributed']
        activity['matches'] &= activity[metric] == board['ranked'] + board['unattributed']
    activity['balance'] = activity_audit.balance(db, uid)
    if not bounds and (status := subscription_status(db, uid, time.time())):
        status['review'] = review_status(db, uid, time.time())
        activity['subscriptions'] = status
    return activity


def set_query(bounds):
    # Each accepted rep belongs to its channel-local day, including sets spanning midnight.
    # Apply the cursor *after* grouping so a set cannot reappear with a partial count.
    sql = """
        WITH daily AS (
            SELECT activity_day(recorded) AS day, challenge_seq, SUM(reps) AS reps,
                   MAX(recorded) AS created, MIN(rowid) AS first_log
            FROM broadcaster_rep_log WHERE user_id=? AND reps>0
    """
    if bounds:
        sql += ' AND recorded>=? AND recorded<?'
    sql += """
            GROUP BY day, challenge_seq
        ), numbered AS (
            SELECT *, COUNT(challenge_seq) OVER (PARTITION BY day ORDER BY first_log) AS ordinal
            FROM daily
        )
        SELECT n.*,r.status,r.accepted,c.target AS set_target FROM numbered n
        LEFT JOIN capture_runs r ON r.challenge_seq=n.challenge_seq AND r.user_id=?
        LEFT JOIN challenges c ON c.seq=r.challenge_seq AND c.user_id=r.user_id
    """
    return sql


def _activity_page(db, uid, sql, args, bounds, include_sets, before, offset):
    # Page the merged timeline, ordering sets first on ties. Keep the row keys private.
    timeline = 'SELECT created, 0 AS is_set, receipt_row AS sort_id FROM receipts'
    sources = 'WITH receipts AS (' + sql + ')'
    if include_sets:
        sources += ', workouts AS (' + set_query(bounds) + ')'
        args.extend((uid, *bounds, uid))
        timeline += ' UNION ALL SELECT created, 1, first_log FROM workouts'
    sources += ', timeline AS (' + timeline + ')'
    total = db.execute(sources + ' SELECT COUNT(*) FROM timeline', args).fetchone()[0]
    if offset >= total:
        return [], total
    # Only materialize the requested entries in Python, including for deep links.
    selected = 'SELECT * FROM timeline' if include_sets else 'SELECT 0 AS is_set, * FROM receipts'
    if before:
        selected += ' WHERE created<=?'
        args.append(before[0])
    order = 'is_set DESC, sort_id DESC' if include_sets else 'receipt_row DESC'
    selected += ' ORDER BY created DESC, ' + order + ' LIMIT ? OFFSET ?'
    args.extend((PAGE_SIZE + 1, offset))
    if not include_sets:
        return db.execute(sources + ' ' + selected, args).fetchall(), total
    query = sources + ', selected AS (' + selected + ''')
        SELECT p.is_set, p.created, r.*, w.* FROM selected p
        LEFT JOIN receipts r ON p.is_set=0 AND r.receipt_row=p.sort_id
        LEFT JOIN workouts w ON p.is_set=1 AND w.first_log=p.sort_id
        ORDER BY p.created DESC, p.is_set DESC, p.sort_id DESC'''
    return db.execute(query, args).fetchall(), total


class ActivityQueries:
    def __init__(self, connection):
        self.connection = connection

    def timeline(self, uid, *, year, month, day, week, viewer, viewer_ref, filter_by, calendar_year, before, offset,
                 start='', end='', timezone=None):
        conditions, kinds, include_sets = _activity_filter(filter_by)
        include_sets = include_sets and not (viewer.strip() or viewer_ref)
        with self.connection() as db:
            db.execute('BEGIN')
            zone = db.execute('SELECT timezone FROM broadcaster_rep_limits WHERE user_id=?', (uid,)).fetchone()
            zone = report_zone(timezone, zone and zone[0])
            db.create_function('activity_day', 1,
                               lambda ts: datetime.fromtimestamp(ts, zone).date().isoformat(), deterministic=True)
            bounds = activity_bounds(zone, calendar_year or year, month, day, week, start, end)
            sql, args = _timeline(uid, bounds, conditions, kinds)
            query = viewer.strip().lstrip('@')
            if query:
                sql += ' AND instr(lower(name),lower(?))>0'
                args.append(query)
            sql = 'SELECT * FROM (' + sql + ')'
            if viewer_ref:
                db.create_function('activity_viewer', 3, lambda *fields: contribution_reference(uid, *fields), deterministic=True)
                sql += ' WHERE activity_viewer(kind,name,twitch_id)=?'
                args.append(viewer_ref)
            if calendar_year:
                # Use the same local dates and filters as the list, without pagination or avatars.
                dates = 'SELECT DISTINCT activity_day(created) FROM (' + sql + ')'
                if include_sets:
                    dates += """ UNION SELECT activity_day(recorded) FROM broadcaster_rep_log
                                 WHERE user_id=? AND recorded>=? AND recorded<? AND reps>0"""
                    args.extend((uid, *bounds))
                return dict(days=[row[0] for row in db.execute(dates+' ORDER BY 1', args)], timezone=str(zone))
            workout = None
            if day and include_sets:
                workout = dict(db.execute("""SELECT COUNT(DISTINCT challenge_seq) AS sets,
                        COALESCE(SUM(reps),0) AS reps, COUNT(*)>COUNT(challenge_seq) AS ungrouped
                        FROM broadcaster_rep_log WHERE user_id=? AND recorded>=? AND recorded<? AND reps>0""",
                        (uid, *bounds)).fetchone())
            audit = _reconcile(db, uid, bounds, sql, args) if filter_by == 'all' and include_sets else None
            page, total = _activity_page(db, uid, sql, args, bounds, include_sets, before, offset)
        return dict(page=page, total=total, timezone=str(zone), workout=workout, audit=audit)
