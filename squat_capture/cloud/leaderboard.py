"""Leaderboard filters and the public response contract."""
from datetime import datetime

from squat_capture.cloud.calendar_periods import week_start
from squat_capture.cloud.receipt_identity import resolve_profiles


def _dates(period, zone):
    now = datetime.now(zone)
    dates = {}
    if period == 'today':
        dates['day'] = now.date().isoformat()
    elif period == 'week':
        dates['week'] = week_start(now.date()).isoformat()
    elif period == 'month':
        dates['month'] = now.strftime('%Y-%m')
    elif period == 'year':
        dates['year'] = now.year
    elif type(period) is int and 2000 <= period <= 2100:
        dates['year'] = period
    elif period != 'all':
        raise ValueError('Invalid leaderboard period')
    return dates


def leaderboard(repository, uid, metric, period, search, offset, *, avatars=None, public=False):
    if (metric not in ('added', 'forgiven') or not isinstance(search, str) or len(search) > 100 or
            type(offset) is not int or offset < 0):
        raise ValueError('Invalid leaderboard filter')
    result, profiles, dates, years = repository.read(
        uid, lambda zone: _dates(period, zone), metric, search, offset, public)
    resolve_profiles(avatars, uid, profiles)
    if public:
        fields = ('rank', 'viewer', 'anonymous', 'twitch', 'avatar', metric)
        leaders = [{key: p[key] for key in fields if key in p} for p in result['leaders']]
        return dict(leaders=leaders, total=result['total'], years=sorted(years, reverse=True))
    return dict(**result, dates=dates)
