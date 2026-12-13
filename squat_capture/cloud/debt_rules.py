"""Cloud debt policies, independent of storage and event providers."""
from dataclasses import dataclass
from decimal import Decimal
from typing import Literal

from squat_capture.squat_rates import MAX_OWED, bits_squats


@dataclass(frozen=True)
class DebtEvent:
    kind: Literal['reward', 'subscription', 'gift', 'bits']
    reward_id: str | None = None
    quantity: int = 0
    is_gift: bool = False


@dataclass(frozen=True)
class DebtChange:
    amount: int = 0
    queue_target: int = 0
    fries: bool = False
    points_order: bool = False


@dataclass(frozen=True)
class DebtNotification:
    key: str
    receipt_kind: str
    event: DebtEvent
    queue_viewer: str = 'Viewer'
    fries_viewer: str = 'Viewer'
    viewer_id: str | None = None
    redeemed_at: float | None = None
    support_viewer: str | None = None
    support_viewer_id: str | None = None
    subscription_tier: str | None = None
    notified_at: float | None = None


def paid_support_enabled(mode):
    return mode != 'points'


def event_change(event, rules, owed):
    mode = rules['trigger_mode']
    if event.kind == 'reward':
        if rules['fries_reward_id'] and event.reward_id == rules['fries_reward_id']:
            return DebtChange(amount=-min(owed, rules['fries_reps']), fries=True)
        if mode != 'paid' and rules['reward_id'] and event.reward_id == rules['reward_id']:
            target = rules['reward_reps']
            if mode == 'legacy':
                return DebtChange(queue_target=target)
            return DebtChange(amount=target, points_order=True)
        return DebtChange()

    if event.kind == 'subscription':
        # Twitch sends a separate gift event for subscriptions paid by a gifter.
        amount = 0 if event.is_gift else rules['sub_reps']
    elif event.kind == 'gift':
        amount = event.quantity * rules['gift_reps']
    elif event.kind == 'bits':
        amount = bits_squats(event.quantity, rules['bits_unit'], rules['bits_reps'],
                             rules['bits_bundle_unit'], rules['bits_bundle_reps'])
    else:
        raise ValueError('Unsupported event')
    if not paid_support_enabled(mode):
        return DebtChange()
    if amount > MAX_OWED:
        raise ValueError('Event exceeds counter limit')
    return DebtChange(amount=amount)


def donation_change(amount, currency, config, mode):
    """Return no receipt for ineligible donations, or a delta plus handling status."""
    if not config['enabled'] or currency != config['currency']:
        return None
    paid = paid_support_enabled(mode)
    delta = int(amount // Decimal(config['unit'])) * config['squats'] if paid else 0
    return (delta, paid) if delta <= MAX_OWED else None


def validated_rules(values, saved):
    required = {'reward_id', 'reward_reps', 'sub_reps', 'gift_reps', 'bits_unit', 'bits_reps'}
    optional = {'bits_bundle_unit', 'bits_bundle_reps', 'fries_reward_id', 'fries_reps', 'reward_daily_limit'}
    if not required <= values.keys() or values.keys() - required - optional - {'trigger_mode'}:
        raise ValueError('Unexpected rule fields')
    mode = values.get('trigger_mode', saved['trigger_mode'])
    if mode not in ('paid', 'points', 'both', saved['trigger_mode']):
        raise ValueError('Invalid trigger mode')
    # Older clients can omit the newer settings.
    values = {**{key: saved[key] for key in optional if key != 'reward_daily_limit'},
              'reward_daily_limit': dict(saved).get('reward_daily_limit', 0), **values, 'trigger_mode': mode}
    reward_fields = {'reward_id', 'fries_reward_id'}
    if any(not isinstance(values[key], str) or len(values[key]) > 100 for key in reward_fields):
        raise ValueError('Invalid reward ID')
    if values['fries_reward_id'] and values['fries_reward_id'] == values['reward_id']:
        raise ValueError('Choose a different Channel Points reward for feeding the cat')
    for key in (required | optional) - reward_fields:
        minimum = 1 if key in ('reward_reps', 'bits_unit', 'bits_bundle_unit', 'fries_reps') else 0
        if type(values[key]) is not int or not minimum <= values[key] <= 100000:
            raise ValueError('Invalid rule value')
    bits_squats(0, values['bits_unit'], values['bits_reps'], values['bits_bundle_unit'], values['bits_bundle_reps'])
    return values
