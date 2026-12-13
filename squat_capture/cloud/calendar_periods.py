"""Calendar boundaries for Overlay statistics."""
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo


def calendar_starts(now, timezone):
    zone = ZoneInfo(timezone or 'UTC')
    today = datetime.fromtimestamp(now, zone).date()
    monday = today - timedelta(days=today.weekday())
    first = today.replace(day=1)
    return {
        'today': datetime.combine(today, time.min, zone).timestamp(),
        'weekly': datetime.combine(monday, time.min, zone).timestamp(),
        'monthly': datetime.combine(first, time.min, zone).timestamp(),
    }
