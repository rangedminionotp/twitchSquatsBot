"""Cloud debt policies, independent of storage and event providers."""
from dataclasses import dataclass
from decimal import Decimal
from typing import Literal

from squat_capture.shared.support.squat_rates import MAX_OWED, bits_squats
from squat_capture.cloud.rewards.rules.bonus_rules import bonus_amount, validate_bonuses

RULE_SWITCHES = ('sub_enabled', 'gift_enabled', 'bits_enabled', 'bits_bundle_enabled',
                 'reward_enabled', 'fries_enabled')
UNIT_FIELDS = ('sub_unit', 'gift_unit', 'reward_unit', 'fries_unit')


def active_rates(rules):
    """Keep stored amounts intact while sharing effective rates with EventSub."""
    rates = {}
    for key in RULE_SWITCHES:
        name = key.removesuffix('_enabled')
        rates[name] = rules.get(name + '_reps', 0) if rules.get(key, True) else 0
    # Legacy zero base rates disabled all Cheers. An explicit switch can now
    # turn off the base tier alone, leaving bundles active.
    if rules.get('bits_enabled', True) and not rates['bits']:
        rates['bits_bundle'] = 0
    return rates


def cheer_amount(quantity, rules, rates):
    if not rates['bits']:
        return bits_squats(quantity, rules['bits_bundle_unit'], rates['bits_bundle'])
    return bits_squats(quantity, rules['bits_unit'], rates['bits'],
                       rules['bits_bundle_unit'], rates['bits_bundle'])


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
    bonus: int = 0


def batch_kind(event, change):
    if event.kind == 'subscription' and change.amount:
        return 'sub'
    if change.fries:
        return 'fries'
    if change.points_order or change.queue_target:
        return 'reward'
    return None


def advance_batch(change, previous, unit):
    """Advance only accepted, unpaired single events, with no retroactive credit."""
    if previous + 1 < unit:
        return previous + 1, DebtChange()
    return 0, change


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
    reward_title: str | None = None
    anonymous: bool = False
    subscription_months: int | None = None


def paid_support_enabled(mode):
    return mode != 'points'


def event_change(event, rules, owed):
    mode = rules['trigger_mode']
    rates = active_rates(rules)
    if event.kind == 'reward':
        if rates['fries'] and rules['fries_reward_id'] and event.reward_id == rules['fries_reward_id']:
            return DebtChange(amount=-min(owed, rates['fries']), fries=True)
        if mode != 'paid' and rates['reward'] and rules['reward_id'] and event.reward_id == rules['reward_id']:
            target = rates['reward']
            if mode == 'legacy':
                return DebtChange(queue_target=target)
            return DebtChange(amount=target, points_order=True)
        return DebtChange()

    bonus = 0
    if event.kind == 'subscription':
        # Twitch sends a separate gift event for subscriptions paid by a gifter.
        amount = 0 if event.is_gift else rates['sub']
    elif event.kind == 'gift':
        amount = (event.quantity // rules.get('gift_unit', 1)) * rates['gift']
        bonus = bonus_amount(rules.get('bonuses', ()), 'gift', event.quantity)
        amount += bonus
    elif event.kind == 'bits':
        amount = cheer_amount(event.quantity, rules, rates)
        bonus = bonus_amount(rules.get('bonuses', ()), 'bits', event.quantity)
        amount += bonus
        # The legacy bundle already includes its premium. Expose that part once.
        if rates['bits'] and rates['bits_bundle']:
            size = rules['bits_bundle_unit']
            premium = rates['bits_bundle'] - size // rules['bits_unit'] * rates['bits']
            bonus += (event.quantity // size) * max(0, premium)
    else:
        raise ValueError('Unsupported event')
    if not paid_support_enabled(mode):
        return DebtChange()
    if amount > MAX_OWED:
        raise ValueError('Event exceeds counter limit')
    return DebtChange(amount=amount, bonus=bonus)


@dataclass(frozen=True)
class TipSettlement:
    """Final, credential-free allocation. Limits consume base before bonus."""
    paid: bool
    base: int
    bonus: int
    gross: int
    per_tip_capped: bool = False
    daily_capped: bool = False

    @property
    def amount(self):
        return self.base + self.bonus


def settle_tip(amount, currency, config, mode, *, source=None, bonuses=(), daily_used=0):
    """Quote a new tip using the broadcaster's already credited total for this day."""
    if not config['enabled'] or currency != config['currency']:
        return None
    if not paid_support_enabled(mode):
        return TipSettlement(False, 0, 0, 0)
    base = int(amount // Decimal(config['unit'])) * config['squats'] if config.get('rate_enabled', True) else 0
    gross = base + bonus_amount(bonuses, source, amount)
    per_tip = min(gross, config.get('per_tip_limit') or gross)
    # Preserve the event ceiling before applying the remaining daily allowance.
    if per_tip > MAX_OWED:
        return None
    daily = config.get('daily_limit')
    credited = min(per_tip, max(0, daily - daily_used)) if daily else per_tip
    credited_base = min(base, credited)
    return TipSettlement(True, credited_base, credited - credited_base, gross,
                         per_tip_capped=per_tip < gross, daily_capped=credited < per_tip)


def donation_change(amount, currency, config, mode, *, source=None, bonuses=()):
    """Compatibility for callers requesting only the per-tip delta and paid state."""
    quote = settle_tip(amount, currency, {**config, 'daily_limit': 0}, mode, source=source, bonuses=bonuses)
    return (quote.amount, quote.paid) if quote else None


def validated_rules(values, saved):
    required = {'reward_id', 'reward_reps', 'sub_reps', 'gift_reps', 'bits_unit', 'bits_reps'}
    optional = {'bits_bundle_unit', 'bits_bundle_reps', 'fries_reward_id', 'fries_reps', 'reward_daily_limit'}
    if not required <= values.keys() or values.keys() - required - optional - set(RULE_SWITCHES) - set(UNIT_FIELDS) - {'trigger_mode', 'bonuses'}:
        raise ValueError('Unexpected rule fields')
    for key in RULE_SWITCHES:
        if key in values and type(values[key]) is not bool:
            raise ValueError('Invalid rule switch')
    mode = values.get('trigger_mode', saved['trigger_mode'])
    if mode not in ('paid', 'points', 'both', saved['trigger_mode']):
        raise ValueError('Invalid trigger mode')
    # Older clients can omit the newer settings.
    values = {**{key: saved[key] for key in (*RULE_SWITCHES, *UNIT_FIELDS, 'bonuses') if key in saved},
              **{key: saved[key] for key in optional if key != 'reward_daily_limit'},
              'reward_daily_limit': dict(saved).get('reward_daily_limit', 0), **values, 'trigger_mode': mode}
    reward_fields = {'reward_id', 'fries_reward_id'}
    if any(not isinstance(values[key], str) or len(values[key]) > 100 for key in reward_fields):
        raise ValueError('Invalid reward ID')
    if values['fries_reward_id'] and values['fries_reward_id'] == values['reward_id']:
        raise ValueError('Choose a different Channel Points reward for feeding the cat')
    validate_bonuses(values.get('bonuses', []))
    for key in (required | optional | (values.keys() & set(UNIT_FIELDS))) - reward_fields:
        minimum = 1 if key.endswith('_unit') or key in ('reward_reps', 'fries_reps') else 0
        if type(values[key]) is not int or not minimum <= values[key] <= 100000:
            raise ValueError('Invalid rule value')
    cheer_amount(0, values, active_rates(values))
    return values
