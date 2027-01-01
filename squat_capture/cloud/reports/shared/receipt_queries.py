"""Shared receipt projection and date boundaries."""
from datetime import date, datetime, time, timedelta

from squat_capture.cloud.reports.shared.receipt_identity import TWITCH_SOURCES

RESULTS = {'added': 'r.amount>0', 'forgiven': 'r.amount<0', 'skipped': 'r.amount=0'}
# Activity and rankings must use the same identity, including on legacy receipts.
RECEIPTS = """SELECT r.rowid AS receipt_row,r.event_key,r.created,r.kind,r.amount,a.label,a.explanation,
    CASE WHEN a.event_key IS NOT NULL THEN a.viewer
         ELSE NULLIF(COALESCE(v.viewer,c.viewer,f.viewer),'Viewer') END AS name,
    d.quantity,d.currency,a.reward_kind,
    COALESCE(NULLIF(a.twitch_id,''),NULLIF(s.viewer_id,''),
             CASE WHEN v.viewer_key LIKE 'twitch:%' THEN substr(v.viewer_key,8) END) AS twitch_id,
    s.paired,c.target,a.restored_from,t.months AS sub_months,0 AS report_only FROM event_receipts r
    LEFT JOIN subscription_tenure t USING(user_id,event_key)
    LEFT JOIN event_activity a USING(user_id,event_key)
    LEFT JOIN support_receipt_viewers v USING(user_id,event_key)
    LEFT JOIN support_receipt_details d USING(user_id,event_key)
    LEFT JOIN challenges c USING(user_id,event_key)
    LEFT JOIN fries_alerts f USING(user_id,event_key)
    LEFT JOIN subscription_notices s USING(user_id,event_key)
    WHERE r.user_id=?"""


def report_receipts(uid, bounds, *, include_credits=True):
    """Reserve negative odd row IDs for credits and negative even ones for adjustments."""
    sql, args = RECEIPTS, [uid]
    if include_credits:
        sql += """ UNION ALL
            SELECT 1-2*r.id,r.event_key,r.created,'channel.subscription.message',r.amount,r.label,
                   'Verified subscription · Activity and leaderboard only. No change to squats owed.',
                   r.viewer,'1',NULL,NULL,r.twitch_id,NULL,NULL,NULL,r.months,1
            FROM visible_subscription_credits r WHERE r.user_id=?"""
        args.append(uid)

    # Resolve legacy logins before filtering so a date or category filter cannot
    # hide an ID collision. Only Twitch receipts can provide or use a match.
    kinds = ','.join('(?)' for _ in TWITCH_SOURCES)
    dates = ' WHERE r.created>=? AND r.created<?' if bounds else ''
    sql = f"""WITH raw AS NOT MATERIALIZED ({sql}),
        twitch_sources(kind) AS (VALUES {kinds}),
        known AS (
            SELECT lower(name) AS login, MIN(twitch_id) AS id
            FROM raw WHERE kind IN (SELECT kind FROM twitch_sources)
              AND twitch_id<>'' AND twitch_id NOT GLOB '*[^0-9]*'
              AND length(name) BETWEEN 1 AND 25 AND name NOT GLOB '*[^a-zA-Z0-9_]*'
              AND lower(name) NOT IN ('anonymous','viewer','unknown')
            GROUP BY lower(name) HAVING MIN(twitch_id)=MAX(twitch_id)
        )
        SELECT r.receipt_row,r.event_key,r.created,r.kind,r.amount,r.label,r.explanation,
               r.name,r.quantity,r.currency,r.reward_kind,COALESCE(r.twitch_id,k.id) AS twitch_id,
               r.paired,r.target,r.restored_from,r.sub_months,r.report_only
        FROM raw r LEFT JOIN known k ON r.twitch_id IS NULL AND k.login=lower(r.name)
             AND r.kind IN (SELECT kind FROM twitch_sources)""" + dates
    return sql, [*args, *sorted(TWITCH_SOURCES), *bounds]


def activity_bounds(zone, year=None, month='', day='', week='', start='', end=''):
    if start or end:
        start, end = date.fromisoformat(start), date.fromisoformat(end)
        if not 0 <= (end - start).days < 365:
            raise ValueError('Invalid date range')
        end += timedelta(days=1)
    elif year:
        start, end = date(year, 1, 1), date(year + 1, 1, 1)
    elif week:
        start = date.fromisoformat(week)
        if start.weekday() != 0:
            raise ValueError('Week must start on Monday')
        end = start + timedelta(days=7)
    elif day or month:
        start = date.fromisoformat(day or month + '-01')
        end = start + timedelta(days=1) if day else (start + timedelta(days=31)).replace(day=1)
    else:
        return []
    return [datetime.combine(d, time.min, zone).timestamp() for d in (start, end)]
