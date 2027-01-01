"""Public contribution summaries. Only settled receipts enter the leaderboard."""
import json
import re

from squat_capture.cloud.integrations.twitch.eventsub.events import REDEMPTION
from squat_capture.cloud.reports.shared.supporter_details import KINDS

ORDER = ('gift', 'sub', 'bits', 'points', 'fries', 'tip', 'other')


def contribution_kind(row):
    if row['kind'] == REDEMPTION:
        return 'fries' if row['amount'] < 0 else 'points'
    kind = KINDS.get(row['kind'], 'other')
    return {'resub': 'sub', 'donation': 'tip'}.get(kind, kind)


def contribution_quantity(kind, row, facts):
    # Subscriptions, redemptions and tips count once per settled event. Never
    # publish a tip's currency or monetary value. Gift and Bits totals can vary.
    if kind not in ('gift', 'bits'):
        return 1
    value = facts.get('quantity') or row['quantity']
    if value is not None and re.fullmatch(r'[1-9][0-9]{0,7}', str(value)):
        return int(value)
    return None


def _legacy_bonus(explanation, quantity, amount):
    """Accept a pre-ledger explanation only if it reproduces this exact settlement."""
    if not explanation or not quantity:
        return 0
    rules = explanation.split(' · ')
    remaining = quantity
    total = extra = 0
    if rules[0] == 'Bundles first' and len(rules) > 1:
        bundle = re.fullmatch(r'([1-9]\d*) → \+(\d+)', rules[1])
        if not bundle:
            return 0
        size, rate = map(int, bundle.groups())
        count, remaining = divmod(quantity, size)
        total = count * rate
        rules = rules[2:]
        if rules and (base := re.fullmatch(r'Every ([1-9]\d*) → \+(\d+)', rules[0])):
            unit, reps = map(int, base.groups())
            extra = count * max(0, rate - size // unit * reps)
    for text in rules:
        rule = re.fullmatch(r'Every ([1-9]\d*) → \+(\d+)( bonus)?', text)
        if not rule:
            return 0
        value = (quantity if rule[3] else remaining) // int(rule[1]) * int(rule[2])
        total += value
        if rule[3]:
            extra += value
    return extra if total == amount else 0


def add_contribution(groups, row):
    kind = contribution_kind(row)
    amount = abs(row['amount'])
    facts = json.loads(row['facts']) if row['facts'] else {}
    quantity = contribution_quantity(kind, row, facts)
    bonus = facts.get('bonus')
    if bonus is None and kind in ('gift', 'bits'):
        bonus = _legacy_bonus(row['explanation'], quantity, amount)
    group = groups.setdefault(kind, dict(kind=kind, quantity=0, squats=0, bonus=0))
    group['squats'] += amount
    # Rows arrive newest first. Never add tenure across renewals or substitute a prior month.
    if kind == 'sub' and group['quantity'] == 0 and row['sub_months']:
        group['months'] = row['sub_months']
    if type(bonus) is int and 0 < bonus <= row['amount']:
        group['bonus'] += bonus
    # Do not present a partial quantity as the full contribution.
    if group['quantity'] is not None:
        group['quantity'] = group['quantity'] + quantity if quantity is not None else None


def contribution_rows(groups):
    return [groups[kind] for kind in ORDER if kind in groups]
