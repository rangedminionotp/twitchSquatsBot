"""Read-only summary queries used by the stream overlay."""
import time
from datetime import datetime

from squat_capture.cloud.reports.shared.supporter_details import support_detail, total_support_details


def latest_supporter(db, uid):
    row = db.execute('''
        SELECT v.viewer, r.amount AS added, r.kind, d.quantity, d.currency
        FROM event_receipts r JOIN support_receipt_viewers v USING (user_id,event_key)
        LEFT JOIN support_receipt_details d USING (user_id,event_key)
        WHERE r.user_id=? AND r.amount>0 AND r.kind NOT LIKE 'channel.channel_points_%'
        ORDER BY r.created DESC, r.event_key DESC LIMIT 1
    ''', (uid,)).fetchone()
    if not row:
        return None
    result = {'viewer': row['viewer'], 'added': row['added']}
    if detail := support_detail(row):
        result['support'] = detail
    return result


def stream_debt_totals(db, uid, period):
    start = datetime.fromisoformat(period['started']).timestamp()
    end = period.get('ended') or time.time()
    return dict(db.execute('''
        SELECT COALESCE(SUM(CASE WHEN amount > 0 THEN amount END),0) AS added,
               COALESCE(SUM(CASE WHEN amount < 0 THEN -amount END),0) AS removed
        FROM event_receipts WHERE user_id=? AND created>=? AND created<?
    ''', (uid, start, end)).fetchone())


def stream_supporters(db, uid, stream):
    if not stream['started']:
        return []
    started = datetime.fromisoformat(stream['started']).timestamp()
    return supporters_between(db, uid, started, stream.get('ended') or time.time())


def supporters_between(db, uid, started, ended):
    return [leader for _, _, leader in ranked_supporters(db, uid, started, ended)]


def ranked_supporters(db, uid, started, ended):
    rows = db.execute('''
        WITH ranked AS (
            SELECT v.viewer_key, v.viewer, r.amount, r.kind, r.event_key,
                   ROW_NUMBER() OVER (PARTITION BY v.viewer_key ORDER BY r.created DESC, r.event_key DESC) AS latest
            FROM event_receipts r JOIN support_receipt_viewers v USING (user_id,event_key)
            WHERE r.user_id=? AND r.created BETWEEN ? AND ?
              AND r.amount>0 AND r.kind NOT LIKE 'channel.channel_points_%'
        ), leaders AS (
            SELECT viewer_key, MAX(CASE WHEN latest=1 THEN viewer END) AS viewer, SUM(amount) AS added
            FROM ranked GROUP BY viewer_key ORDER BY added DESC, viewer COLLATE NOCASE, viewer_key LIMIT 3
        )
        SELECT l.viewer_key, l.viewer, l.added, r.kind, d.quantity, d.currency
        FROM leaders l JOIN ranked r USING (viewer_key)
        LEFT JOIN support_receipt_details d ON d.user_id=? AND d.event_key=r.event_key
        ORDER BY l.added DESC, l.viewer COLLATE NOCASE, l.viewer_key
    ''', (uid, started, ended, uid))
    leaders = {}
    for row in rows:
        leader, details = leaders.setdefault(row['viewer_key'], ({'viewer': row['viewer'], 'added': row['added']}, []))
        details.append(row)
    return [(key, details[0]['kind'], {**leader, 'contributions': total_support_details(details)})
            for key, (leader, details) in leaders.items()]
