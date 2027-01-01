"""Rules for cumulative rep reports and broadcaster daily budgets."""
from dataclasses import dataclass
from datetime import datetime, time, timedelta
from secrets import compare_digest
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from squat_capture.cloud.live.challenges.challenge_types import SQUATS


MAX_LIFETIME_REPS = 1_000_000_000


class ChallengeConflict(Exception):
    pass


class DailyLimitReached(ChallengeConflict):
    pass


def validate_reported_count(count):
    if type(count) is not int or not 0 <= count <= 100000:
        raise ValueError('Count must be a bounded nonnegative integer')


def pending_reps(count, *, accepted, status, lease_until, current_lease, lease, now):
    # A lost acknowledgment can be retried even after pause or completion.
    if count <= accepted:
        return 0
    if status != 'active' or lease_until <= now or not compare_digest(lease, current_lease):
        raise ChallengeConflict('Camera lease expired or challenge paused. Reconcile before counting.')
    return count - accepted


def validate_set_capacity(requested, done, target):
    if requested > target - done:
        raise ValueError('Count exceeds remaining challenge')


def validate_free_target(target, done=0):
    if not SQUATS.goal.accepts(target):
        raise ValueError(f'Set target must be a whole number from {SQUATS.goal.minimum} to {SQUATS.goal.maximum}.')
    if target <= done:
        raise ChallengeConflict('Set target must be greater than the reps already completed.')


def daily_set_target(max_reps, remaining):
    if remaining is None:
        raise ChallengeConflict('Set a daily rep limit to start automatic sets.')
    if remaining == 0:
        raise DailyLimitReached('Daily rep limit reached. Try again after local midnight.')
    return min(max_reps, remaining)


@dataclass(frozen=True)
class RepProgress:
    accepted: int
    delta: int
    status: str
    release_lease: bool
    daily_limit_reached: bool


def plan_progress(requested, *, accepted, done, target, daily_remaining):
    clipped = daily_remaining is not None and requested > daily_remaining
    delta = daily_remaining if clipped else requested
    status = 'completed' if done + delta == target else 'active'
    return RepProgress(accepted + delta, delta, status, clipped, clipped or daily_remaining == delta)


def completion_totals(owed, lifetime, delta):
    lifetime += delta
    if lifetime > MAX_LIFETIME_REPS:
        raise ChallengeConflict('Lifetime counter limit reached.')
    return max(0, owed - delta), lifetime


def local_day_bounds(now, timezone):
    zone = ZoneInfo(timezone or 'UTC')
    day = datetime.fromtimestamp(now, zone).date()
    start = datetime.combine(day, time.min, zone).timestamp()
    end = datetime.combine(day + timedelta(days=1), time.min, zone).timestamp()
    return start, end


def daily_budget(limit, timezone, completed):
    return {'limit': limit, 'timezone': timezone, 'completed': completed,
            'remaining': max(0, limit - completed) if limit else None}


def validate_daily_limit(limit, timezone):
    if type(limit) is not int or not 0 <= limit <= 100000:
        raise ValueError('Daily rep limit must be a whole number from 0 to 100000')
    if not isinstance(timezone, str) or not 1 <= len(timezone) <= 100:
        raise ValueError('Enter a valid IANA timezone')
    try:
        ZoneInfo(timezone)
    except (ZoneInfoNotFoundError, ValueError):
        raise ValueError('Enter a valid IANA timezone') from None
