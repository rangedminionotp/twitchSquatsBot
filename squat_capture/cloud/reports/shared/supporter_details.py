"""Display original support amounts without using squat conversion rates."""
from collections import defaultdict
from decimal import Decimal

from squat_capture.cloud.integrations.twitch.renewals.subscription_rules import RESUBSCRIPTION, SUBSCRIPTION


KINDS = {
    SUBSCRIPTION: 'sub',
    'manual-prime-sub': 'sub',
    RESUBSCRIPTION: 'resub',
    'manual-leaderboard-resub': 'resub',
    'channel.subscription.gift': 'gift',
    'channel.cheer': 'bits',
    'streamlabs': 'donation',
    'streamelements': 'donation',
}
ORDER = ('sub', 'resub', 'gift', 'bits', 'donation')


def support_detail(row):
    kind = KINDS.get(row['kind'])
    if not kind:
        return None
    quantity = '1' if kind in ('sub', 'resub') else row['quantity']
    detail = {'kind': kind, 'quantity': quantity, 'currency': row['currency']}
    if kind == 'gift' and quantity is None:
        # A successful gift receipt proves at least one gift, even if its original total is missing.
        detail.update(quantity='1', partial=True)
    return detail


def total_support_details(rows):
    totals = defaultdict(Decimal)
    incomplete = set()
    for row in rows:
        detail = support_detail(row)
        if not detail:
            continue
        key = (detail['kind'], detail['currency'])
        if detail['quantity'] is None or detail.get('partial'):
            incomplete.add(key)
        if detail['quantity'] is not None:
            totals[key] += Decimal(detail['quantity'])
    result = []
    for key in sorted(totals.keys() | incomplete, key=lambda item: (ORDER.index(item[0]), item[1] or '')):
        kind, currency = key
        result.append({'kind': kind, 'currency': currency, 'quantity': format(totals[key], 'f') if key in totals else None,
                       'partial': key in incomplete and key in totals})
    return result
