"""Shared receipt projection and date boundaries."""
from datetime import date, datetime, time, timedelta

RESULTS = {'added': 'r.amount>0', 'forgiven': 'r.amount<0', 'skipped': 'r.amount=0'}
# Activity and rankings must use the same identity, including on legacy receipts.
RECEIPTS = """SELECT r.rowid AS receipt_row,r.event_key,r.created,r.kind,r.amount,a.label,a.explanation,
    CASE WHEN a.event_key IS NOT NULL THEN a.viewer
         ELSE NULLIF(COALESCE(v.viewer,c.viewer,f.viewer),'Viewer') END AS name,
    d.quantity,d.currency,a.reward_kind,
    COALESCE(a.twitch_id,s.viewer_id,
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
    dates = ' AND r.created>=? AND r.created<?' if bounds else ''
    sql, args = RECEIPTS + dates, [uid, *bounds]
    if include_credits:
        sql += """ UNION ALL
            SELECT 1-2*r.id,r.event_key,r.created,'channel.subscription.message',r.amount,r.label,
                   'Verified subscription · Activity and leaderboard only. No change to squats owed.',
                   r.viewer,'1',NULL,NULL,r.twitch_id,NULL,NULL,NULL,r.months,1
            FROM visible_subscription_credits r WHERE r.user_id=?""" + dates
        args.extend([uid, *bounds])
    return sql, args


def activity_bounds(zone, year=None, month='', day='', week=''):
    if year:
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
