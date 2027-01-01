"""Private stream reports. Read one consistent snapshot without replaying events."""
from datetime import datetime, timezone

from squat_capture.cloud.reports.leaderboard.ranking import ranking


def stream_start(value):
    try:
        start = datetime.fromisoformat(value.replace('Z', '+00:00'))
    except (ValueError, TypeError, AttributeError):
        return None
    return (start if start.tzinfo else start.replace(tzinfo=timezone.utc)).timestamp()


def _owed(db, uid, before):
    row = db.execute("""SELECT owed_after FROM activity_ledger WHERE user_id=? AND created<?
                        ORDER BY seq DESC LIMIT 1""", (uid, before)).fetchone()
    # Never substitute today's balance for a pre-ledger session.
    return row[0] if row else None


def _support(db, uid, bounds, metric):
    board, _ = ranking(db, uid, bounds, metric=metric, limit=2)
    leaders = board['leaders']
    top = None
    if leaders:
        top = dict(viewer=leaders[0]['viewer'], count=leaders[0][metric],
                   tied=len(leaders) > 1 and leaders[1]['rank'] == 1)
    return board['ranked'] + board['unattributed'], top


def stream_recap(connection, uid, stream_id):
    if stream_id is not None and (not isinstance(stream_id, str) or not 0 < len(stream_id) <= 128):
        raise ValueError()
    with connection() as db:
        db.execute('BEGIN')
        zone = db.execute('SELECT timezone FROM broadcaster_rep_limits WHERE user_id=?', (uid,)).fetchone()
        sessions = []
        selected = None
        for row in db.execute("""SELECT stream_id,started,ended,completed FROM stream_sessions
                                 WHERE user_id=? AND ended IS NOT NULL ORDER BY started DESC,rowid DESC""", (uid,)):
            start = stream_start(row['started'])
            if start is None or row['ended'] <= start:
                continue
            session = dict(id=row['stream_id'], started=start, ended=row['ended'])
            sessions.append(session)
            if row['stream_id'] == stream_id or (stream_id is None and not selected):
                selected = dict(session, completed=row['completed'])
        if selected:
            bounds = selected['started'], selected['ended']
            added, challenger = _support(db, uid, bounds, 'added')
            forgiven, feeder = _support(db, uid, bounds, 'forgiven')
            adjustment = db.execute("""SELECT COALESCE(SUM(owed_after-owed_before),0) FROM activity_ledger
                                       WHERE user_id=? AND kind='adjustment' AND created>=? AND created<?""",
                                    (uid, *bounds)).fetchone()[0]
            selected.update(added=added, forgiven=forgiven, challenger=challenger, feeder=feeder,
                            before=_owed(db, uid, bounds[0]), after=_owed(db, uid, bounds[1]),
                            adjustment=adjustment)
        return dict(timezone=(zone and zone[0]) or 'UTC', sessions=sessions, report=selected)
