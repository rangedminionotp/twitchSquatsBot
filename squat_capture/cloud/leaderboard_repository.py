"""Channel-scoped leaderboard reads and share link storage."""
import secrets
from datetime import datetime
from zoneinfo import ZoneInfo

from squat_capture.cloud.ranking import ranking
from squat_capture.cloud.receipt_queries import activity_bounds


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
            elif action != 'status':
                raise ValueError('Unknown sharing action')
            row = db.execute('SELECT public_id FROM leaderboard_links WHERE user_id=?', (uid,)).fetchone()
            return {'path': '/leaderboard/' + row[0] if row else None}

    def read(self, uid, dates_for, metric, search, offset, public):
        years = set()
        with self.connection() as db:
            db.execute('BEGIN')
            row = db.execute('SELECT timezone FROM broadcaster_rep_limits WHERE user_id=?', (uid,)).fetchone()
            zone = ZoneInfo((row and row[0]) or 'UTC')
            dates = dates_for(zone)
            result, profiles = ranking(db, uid, activity_bounds(zone, **dates), metric, search, offset, public=public,
                                       include_credits=True)
            if public:
                # The channel balance is current even on historical or empty boards.
                result['channel'], result['channel_avatar'], result['owed'] = db.execute(
                    'SELECT login, avatar_url, owed FROM users WHERE id=?', (uid,)).fetchone()
                for (created,) in db.execute('SELECT created FROM visible_subscription_credits WHERE user_id=?', (uid,)):
                    years.add(datetime.fromtimestamp(created, zone).year)
                # Do not use the private Wrapped report (it also includes personal workouts).
                before = datetime(2101, 1, 1, tzinfo=zone).timestamp()
                while True:
                    last = db.execute('SELECT MAX(created) FROM event_receipts WHERE user_id=? '
                                      'AND created<? AND amount<>0', (uid, before)).fetchone()[0]
                    if not last or (year := datetime.fromtimestamp(last, zone).year) < 2000:
                        break
                    years.add(year)
                    before = datetime(year, 1, 1, tzinfo=zone).timestamp()
        return result, profiles, dates, years
