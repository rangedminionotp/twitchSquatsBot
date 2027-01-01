"""Leaderboard filters and the public response contract."""
from datetime import datetime, timedelta
import hmac
import secrets

from squat_capture.cloud.reports.shared.calendar_periods import week_start
from squat_capture.cloud.reports.shared.receipt_identity import resolve_profiles

# Ephemeral animation keys keep same-name supporters distinct without exposing
# Twitch IDs or the private activity filters. A restart resets the animation baseline.
_ROW_SECRET = secrets.token_bytes(32)


def _dates(period, now):
    dates = {}
    if period == 'today':
        dates['day'] = now.date().isoformat()
    elif period == 'week':
        dates['week'] = week_start(now.date()).isoformat()
    elif period in ('last7', 'last30', 'last365'):
        dates['start'] = (now.date() - timedelta(days=int(period[4:])-1)).isoformat()
        dates['end'] = now.date().isoformat()
    elif period == 'month':
        dates['month'] = now.strftime('%Y-%m')
    elif period == 'year':
        dates['year'] = now.year
    elif type(period) is int and 2000 <= period <= 2100:
        dates['year'] = period
    elif period != 'all':
        raise ValueError('Invalid leaderboard period')
    return dates


def leaderboard(repository, uid, metric, period, search, offset, *, avatars=None, public=False,
                category='all', public_id=None, timezone=None):
    if (metric not in ('added', 'forgiven', 'activity') or not isinstance(search, str) or len(search) > 100 or
            category not in ('all', 'added', 'completed', 'forgiven') or
            (category != 'all' and metric != 'activity') or type(offset) is not int or not 0 <= offset <= 2**53-1):
        raise ValueError('Invalid leaderboard filter')

    def calendar(zone):
        now = datetime.now(zone)
        return _dates(period, now), now.date()

    result, profiles, dates, years = repository.read(
        uid, calendar, metric, search, offset, public, category, public_id, timezone)
    resolve_profiles(avatars, uid, profiles)
    if public or metric == 'activity':
        avatar = result['channel_avatar'] or ''
        channel = dict(years=sorted(years, reverse=True), channel=result['channel'], owed=result['owed'],
                       channel_avatar=avatar if avatar.startswith('https://static-cdn.jtvnw.net/') else None)
        if result.get('activity_enabled'):
            channel['activity_enabled'] = True
    if metric == 'activity':
        for entry in result['entries']:
            material = uid + '\0' + entry['key']
            entry['key'] = hmac.digest(_ROW_SECRET, material.encode(), 'sha256').hex()[:24]
            if entry.get('streamer'):
                entry['avatar'] = channel['channel_avatar']
            elif not (entry.get('avatar') or '').startswith('https://static-cdn.jtvnw.net/'):
                entry.pop('avatar', None)
        return dict(**channel, entries=result['entries'], total=result['total'], summary=result['summary'],
                    timezone=result['timezone'], today=result['today'])
    if public:
        fields = ('rank', 'viewer', 'anonymous', 'twitch', 'avatar', metric, 'breakdown')
        leaders = []
        for person in result['leaders']:
            row = {key: person[key] for key in fields if key in person}
            row['key'] = hmac.digest(_ROW_SECRET, person['viewer_ref'].encode(), 'sha256').hex()[:24]
            leaders.append(row)
        if timezone is not None:
            channel['timezone'] = result['timezone']
        return dict(leaders=leaders, total=result['total'], summary=result['summary'], **channel)
    return dict(**result, dates=dates, years=sorted(years, reverse=True))
