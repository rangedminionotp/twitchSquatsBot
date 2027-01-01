"""Calendar boundaries for Overlay and History statistics."""
import re
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


def report_zone(device_zone, channel_zone):
    """Resolve a read-only calendar, without changing the broadcaster's budget."""
    if device_zone is None:
        return ZoneInfo(channel_zone or 'UTC')
    if (not isinstance(device_zone, str) or len(device_zone) > 100 or
            not re.fullmatch(r'[A-Za-z0-9_+-]+(?:/[A-Za-z0-9_+-]+)*', device_zone)):
        raise ValueError('Invalid report time zone')
    try:
        return ZoneInfo(device_zone)
    except ZoneInfoNotFoundError:
        # The browser may have newer IANA data than the server.
        return ZoneInfo(channel_zone or 'UTC')


def week_start(day):
    return day - timedelta(days=day.weekday())


def calendar_starts(now, timezone):
    zone = ZoneInfo(timezone or 'UTC')
    today = datetime.fromtimestamp(now, zone).date()
    monday = week_start(today)
    first = today.replace(day=1)
    return {
        'today': datetime.combine(today, time.min, zone).timestamp(),
        'weekly': datetime.combine(monday, time.min, zone).timestamp(),
        'monthly': datetime.combine(first, time.min, zone).timestamp(),
    }
