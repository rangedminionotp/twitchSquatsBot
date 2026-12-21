"""Translate accepted events into immutable activity details."""
from decimal import Decimal

from squat_capture.cloud import activity_audit
from squat_capture.cloud.activity_labels import LABELS
from squat_capture.cloud.bonus_rules import bonus_amount
from squat_capture.cloud.debt_rules import active_rates, paid_support_enabled
from squat_capture.cloud.events import REDEMPTION


def _save(db, uid, key, viewer, label, explanation, twitch_id=None, reward_kind=None):
    name = viewer.strip()[:100] if isinstance(viewer, str) else None
    if not isinstance(twitch_id, str) or not twitch_id.isdecimal():
        twitch_id = None
    db.execute('''INSERT INTO event_activity
                  (user_id,event_key,viewer,label,explanation,twitch_id,reward_kind)
                  VALUES(?,?,?,?,?,?,?)''', (uid, key, name or None, label, explanation, twitch_id, reward_kind))


def _support_rule(rules, kind, unit, reps, delta, paid, currency=''):
    if not paid:
        return 'Paid support disabled'
    parts = [f'Every {unit}{currency} → +{reps}'] if reps else []
    if kind == 'bits':
        bundle = active_rates(rules)['bits_bundle']
        if bundle:
            parts.insert(0, f"Bundles first · {rules['bits_bundle_unit']} → +{bundle}")
    for row in rules.get('bonuses', ()):
        if row['enabled'] and row['kind'] == kind:
            parts.append(f"Every {row['unit']}{currency} → +{row['reps']} bonus")
    if not parts:
        return 'Rule disabled'
    if not delta:
        parts.insert(0, 'Below threshold')
    return ' · '.join(parts)


def _facts(rules, kind, quantity, delta, unit, rate):
    # Store only the rate for this event. Never serialize a provider config or payload.
    bonuses = [dict(unit=b['unit'], reps=b['reps']) for b in rules.get('bonuses', ())
               if b['enabled'] and b['kind'] == kind]
    extra = bonus_amount(rules.get('bonuses', ()), kind, quantity) if delta > 0 else 0
    rule = dict(unit=unit, reps=rate, bonuses=bonuses, mode=rules['trigger_mode'])
    if kind == 'bits' and (bundle := active_rates(rules)['bits_bundle']):
        size = rules['bits_bundle_unit']
        rule['bundle'] = dict(unit=size, reps=bundle)
        # A legacy 1000 → 30 tier includes the 2 × 10 base when it is active.
        if rate and delta > 0:
            extra += (quantity // size) * max(0, bundle - size // unit * rate)
    if kind in ('fries', 'reward'):
        rule['daily_limit'] = rules['reward_daily_limit']
    return dict(quantity=str(quantity), rule=rule, base=delta-extra, bonus=extra)


def record_tip(db, uid, key, viewer, amount, currency, config, source, rules, delta, paid):
    reps = config['squats'] if config.get('rate_enabled', True) else 0
    rule = _support_rule(rules, source, config['unit'], reps, delta, paid, ' ' + currency)
    facts = _facts(rules, source, amount, delta, config['unit'], reps)
    if paid and (config.get('per_tip_limit') or config.get('daily_limit')):
        base = int(amount // Decimal(config['unit'])) * reps
        gross = base + bonus_amount(rules.get('bonuses', ()), source, amount)
        if gross > delta:
            facts.update(base=min(base, delta), bonus=max(0, delta - base), uncapped=gross)
            rule = rule.removeprefix('Below threshold · ') + f' · Tip limit applied ({gross} → {delta})'
    _save(db, uid, key, viewer, f'{LABELS[source]} · {amount} {currency}', rule)
    activity_audit.event(db, uid, key, dict(facts, currency=currency))


def record_twitch(db, uid, notice, rules=None, change=None, reason=None, *, paired=False):
    event = notice.event
    label = LABELS[notice.receipt_kind]
    reward_kind = None
    twitch_id = notice.support_viewer_id
    viewer = 'Anonymous' if notice.anonymous else notice.support_viewer
    if event.kind == 'reward':
        twitch_id = notice.viewer_id
        viewer = notice.support_viewer
        title = notice.reward_title
        if isinstance(title, str) and title.strip():
            label = title.strip()[:100]
        if rules is not None:
            name = None
            if event.reward_id:
                if event.reward_id == rules['fries_reward_id']:
                    name = 'fries'
                elif event.reward_id == rules['reward_id']:
                    name = 'reward'
            reward_kind = name
            if name == 'fries' and label == LABELS[REDEMPTION]:
                label = 'Feed the cat'
            if not name:
                reason = 'No matching squat rule'
            elif not reason:
                if change.queue_target:
                    reason = f'Queued challenge · {change.queue_target} reps'
                elif change.fries and not change.amount:
                    reason = 'No squats owed'
                elif not change.amount:
                    reason = 'Rule disabled'
                else:
                    sign = '−' if change.fries else '+'
                    reps = rules[name + '_reps']
                    reason = f"Every {rules[name + '_unit']} → {sign}{reps}"
                    if change.fries and -change.amount < reps:
                        reason += ' · Limited to squats owed'
    elif event.kind == 'subscription':
        if event.is_gift:
            label, reason = 'Gift received', 'Only the gift sender event counts'
        elif not reason:
            if not paid_support_enabled(rules['trigger_mode']):
                reason = 'Paid support disabled'
            elif not change.amount:
                reason = 'Rule disabled'
            else:
                reason = f"Every {rules['sub_unit']} → +{change.amount}"
    else:
        unit = 'Bits' if event.kind == 'bits' else ('gift sub' if event.quantity == 1 else 'gift subs')
        label = f'{event.quantity:,} {unit}'
        reason = _support_rule(rules, event.kind, rules[event.kind + '_unit'],
                               active_rates(rules)[event.kind], change.amount,
                               paid_support_enabled(rules['trigger_mode']))
    _save(db, uid, notice.key, viewer, label, reason, None if notice.anonymous else twitch_id, reward_kind)
    kind = reward_kind if event.kind == 'reward' else ('sub' if event.kind == 'subscription' else event.kind)
    quantity = event.quantity if kind in ('bits', 'gift') else 1
    facts = dict(quantity=str(quantity))
    if kind and rules:
        facts = _facts(rules, kind, quantity, change.amount, rules[kind + '_unit'], active_rates(rules)[kind])
    facts['occurred'] = notice.redeemed_at if event.kind == 'reward' else notice.notified_at
    # Distinguish a genuine zero (e.g. a batched sub) from a gift or a second notice.
    if event.kind == 'subscription' and not event.is_gift and not paired:
        facts['subscription_alert'] = True
    if notice.subscription_tier in ('1000','2000','3000'):
        facts['tier'] = notice.subscription_tier
    activity_audit.event(db, uid, notice.key, facts)
