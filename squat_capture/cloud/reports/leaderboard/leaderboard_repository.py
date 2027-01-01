"""Channel-scoped leaderboard reads and share link storage."""
import secrets
from datetime import datetime

from squat_capture.cloud.reports.leaderboard.ranking import ranking
from squat_capture.cloud.reports.leaderboard.board_activity import board_activity
from squat_capture.cloud.reports.shared.calendar_periods import report_zone
from squat_capture.cloud.reports.shared.receipt_queries import activity_bounds


def _years(db, uid, zone, query):
    # One indexed lookup per year, with the same calendar as the selected report.
    before = datetime(2101, 1, 1, tzinfo=zone).timestamp()
    while True:
        last = db.execute(query, (uid, before)).fetchone()[0]
        if not last or (year := datetime.fromtimestamp(last, zone).year) < 2000:
            return
        yield year
        before = datetime(year, 1, 1, tzinfo=zone).timestamp()


class LeaderboardRepository:
    def __init__(self, connection):
        self.connection = connection

    def owner(self, public_id):
        with self.connection() as db:
            row = db.execute('SELECT user_id FROM leaderboard_links WHERE public_id=?', (public_id,)).fetchone()
            return row[0] if row else None

    def share_link(self, uid, action):
        """One opt-in public address per channel, independent of all overlay keys."""
        with self.connection() as db:
            if action == 'create':
                db.execute('INSERT INTO leaderboard_links(user_id,public_id) VALUES(?,?) '
                           'ON CONFLICT(user_id) DO NOTHING', (uid, secrets.token_urlsafe(24)))
            elif action == 'disable':
                db.execute('DELETE FROM leaderboard_links WHERE user_id=?', (uid,))
            elif action in ('enable_activity', 'disable_activity'):
                db.execute('UPDATE leaderboard_links SET activity_enabled=? WHERE user_id=?',
                           (action == 'enable_activity', uid))
            elif action != 'status':
                raise ValueError('Unknown sharing action')
            row = db.execute('SELECT public_id,activity_enabled FROM leaderboard_links WHERE user_id=?', (uid,)).fetchone()
            return {'path': '/leaderboard/' + row[0] if row else None, 'activity': bool(row and row[1])}

    def read(self, uid, dates_for, metric, search, offset, public, category, public_id, timezone):
        years = set()
        with self.connection() as db:
            db.execute('BEGIN')
            # Re-check the exact link in the same snapshot, even after resolving its owner.
            enabled = not public
            if public and public_id:
                link = db.execute('SELECT activity_enabled FROM leaderboard_links WHERE user_id=? AND public_id=?',
                                  (uid, public_id)).fetchone()
                if not link:
                    raise PermissionError
                enabled = bool(link[0])
            if metric == 'activity' and not enabled:
                raise PermissionError
            row = db.execute('SELECT timezone FROM broadcaster_rep_limits WHERE user_id=?', (uid,)).fetchone()
            zone = report_zone(timezone, row and row[0])
            dates, today = dates_for(zone)
            bounds = activity_bounds(zone, **dates)
            if metric == 'activity':
                result, profiles = board_activity(db, uid, zone, today, bounds, search, category, offset)
            else:
                result, profiles = ranking(db, uid, bounds, metric, search, offset, public=public, include_credits=True)
            if public or metric == 'activity':
                result['activity_enabled'] = enabled
                # The channel balance is current even on historical or empty boards.
                result['channel'], result['channel_avatar'], result['owed'] = db.execute(
                    'SELECT login, avatar_url, owed FROM users WHERE id=?', (uid,)).fetchone()
            result['timezone'] = str(zone)
            for (created,) in db.execute('SELECT created FROM visible_subscription_credits WHERE user_id=?', (uid,)):
                years.add(datetime.fromtimestamp(created, zone).year)
            if enabled:
                years.update(_years(db, uid, zone, "SELECT MAX(settled) FROM seasonal_events "
                                                   "WHERE user_id=? AND settled<? AND status='applied'"))
                years.update(_years(db, uid, zone, 'SELECT MAX(recorded) FROM broadcaster_rep_log '
                                                  'WHERE user_id=? AND recorded<? AND reps>0'))
            years.update(_years(db, uid, zone, 'SELECT MAX(created) FROM event_receipts '
                                              'WHERE user_id=? AND created<? AND amount<>0'))
        return result, profiles, dates, years
