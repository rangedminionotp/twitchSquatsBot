"""Twitch settlement policy. No SQL, clocks, network calls or mutable counters."""
from dataclasses import dataclass

from squat_capture.cloud.rewards.rules.debt_rules import DebtChange, advance_batch, batch_kind
from squat_capture.cloud.integrations.twitch.renewals.subscription_rules import SUBSCRIPTION_TIERS, counterpart_kind


@dataclass(frozen=True)
class SettlementPlan:
    change: DebtChange
    track_redemption: bool = False
    daily_limit: int = 0
    counterpart: str | None = None
    batch: str | None = None
    unit: int = 1


@dataclass(frozen=True)
class Settlement:
    change: DebtChange
    reason: str | None = None
    record_usage: bool = False
    progress: int | None = None


def plan_settlement(notice, change, rules):
    """Determine the applicable constraints before any of them can zero the amount."""
    budgeted = change.fries or change.points_order or change.queue_target > 0
    limit = rules['reward_daily_limit'] if budgeted else 0
    viewer = notice.viewer_id
    track = budgeted and isinstance(viewer, str) and viewer.isdecimal() and notice.redeemed_at is not None
    if limit and not track:
        raise ValueError('Missing redemption viewer ID or timestamp')

    opposite = None
    subscriber = notice.support_viewer_id
    if (change.amount > 0 and isinstance(subscriber, str) and subscriber.isdecimal()
            and notice.subscription_tier in SUBSCRIPTION_TIERS):
        opposite = counterpart_kind(notice.receipt_kind)
    kind = batch_kind(notice.event, change)
    unit = rules[kind + '_unit'] if kind else 1
    return SettlementPlan(change, track, limit, opposite, kind if unit > 1 else None, unit)


def settle_event(plan, *, used, paired, progress):
    """Blocked or paired notices never advance a batch. Accepted partial batches use quota."""
    if plan.daily_limit and used >= plan.daily_limit:
        return Settlement(DebtChange(), f'Viewer daily limit reached ({plan.daily_limit})')
    if paired:
        return Settlement(DebtChange(), 'Already counted with the matching subscription notification')
    if plan.batch:
        count, change = advance_batch(plan.change, progress, plan.unit)
        reason = f'Waiting for more events · {count} / {plan.unit}' if count else None
        return Settlement(change, reason, plan.track_redemption, count)
    return Settlement(plan.change, record_usage=plan.track_redemption)
