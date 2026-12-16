"""Read-only annual and monthly reports in each channel's time zone."""
from datetime import datetime
from zoneinfo import ZoneInfo
from squat_capture.cloud.leaderboard import ranking, resolve_profiles


class ChannelHistory:
    def __init__(self, store):
        self.store = store

    @staticmethod
    def _activity_years(db, uid, zone):
        # Jump over whole years using the channel's timestamp indexes. Zero-value
        # receipts (e.g. ignored events) don't represent a change to the counter.
        years = set()
        before = datetime(2101, 1, 1, tzinfo=zone).timestamp()
        while True:
            latest = db.execute("""
                SELECT MAX(
                    COALESCE((SELECT MAX(recorded) FROM broadcaster_rep_log
                              WHERE user_id=? AND recorded<? AND reps<>0), 0),
                    COALESCE((SELECT MAX(created) FROM event_receipts
                              WHERE user_id=? AND created<? AND amount<>0), 0)
                )""", (uid, before, uid, before)).fetchone()[0]
            year = datetime.fromtimestamp(int(latest), zone).year
            if year < 2000:
                return years
            years.add(year)
            before = datetime(year, 1, 1, tzinfo=zone).timestamp()

    def history(self, uid, year, *, avatars=None):
        if type(year) is not int or not 2000 <= year <= 2100:
            raise ValueError()
        with self.store.connection() as db:
            db.execute('BEGIN')
            row = db.execute('SELECT timezone FROM broadcaster_rep_limits WHERE user_id=?',(uid,)).fetchone()
            zone = ZoneInfo((row and row[0]) or 'UTC')
            years = self._activity_years(db, uid, zone)
            stream_counts = [0] * 12
            for (started,) in db.execute("""SELECT unixepoch(started) FROM stream_sessions
                    WHERE user_id=? AND unixepoch(started)>=? AND unixepoch(started)<?""",
                    (uid, datetime(2000, 1, 1, tzinfo=zone).timestamp(),
                     datetime(2101, 1, 1, tzinfo=zone).timestamp())):
                local = datetime.fromtimestamp(started, zone)
                years.add(local.year)
                if local.year == year:
                    stream_counts[local.month - 1] += 1
            bounds = [datetime(year+i//12, i%12+1, 1, tzinfo=zone).timestamp() for i in range(13)]
            daily = {}
            completed = [0] * 12
            for recorded, reps in db.execute("""SELECT recorded,reps FROM broadcaster_rep_log
                    WHERE user_id=? AND recorded>=? AND recorded<?""", (uid,bounds[0],bounds[-1])):
                local = datetime.fromtimestamp(recorded, zone).date()
                day = local.isoformat()
                daily[day] = daily.get(day, 0) + reps
                completed[local.month - 1] += reps
            args = (uid,bounds[0],bounds[-1])
            months = [dict(completed=completed[i], streams=stream_counts[i], added=0, forgiven=0)
                      for i in range(12)]
            daily_changes = {}
            for created, amount in db.execute("""SELECT created,amount FROM event_receipts
                    WHERE user_id=? AND created>=? AND created<? AND amount<>0""",args):
                local = datetime.fromtimestamp(created, zone).date()
                change = daily_changes.setdefault(local.isoformat(), {'added':0, 'forgiven':0})
                field = 'added' if amount>0 else 'forgiven'
                change[field] += abs(amount)
                months[local.month-1][field] += abs(amount)
            board, profiles = ranking(db, uid, (bounds[0], bounds[-1]), limit=3)
        resolve_profiles(avatars, uid, profiles)
        contributors, leaders = board['total'], board['leaders']
        return {'year':year,'years':sorted(years, reverse=True),'timezone':str(zone),'months':months,
                'streams':sum(stream_counts),'contributors':contributors,'leaders':leaders,'daily':daily,
                'daily_changes':daily_changes,
                **{key:sum(m[key] for m in months) for key in ('completed','added','forgiven')}}
