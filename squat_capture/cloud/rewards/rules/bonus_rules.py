"""Per-event extras. No session state or carry between batches."""
from decimal import Decimal, InvalidOperation

PROVIDERS = ('streamlabs', 'streamelements')


def validate_bonuses(rows):
    if not isinstance(rows, list) or len(rows) > 32:
        raise ValueError('Use up to 32 bonus rules.')
    for row in rows:
        if not isinstance(row, dict) or row.keys() != {'kind', 'unit', 'reps', 'enabled'}:
            raise ValueError('Invalid bonus fields')
        if type(row['enabled']) is not bool or type(row['reps']) is not int or not 1 <= row['reps'] <= 100000:
            raise ValueError('Invalid bonus amount')
        unit = row['unit']
        if row['kind'] in PROVIDERS:
            validate_tip_unit(unit)
        elif row['kind'] not in ('gift', 'bits') or type(unit) is not int or not 1 <= unit <= 100000:
            raise ValueError('Invalid bonus threshold')
    return rows


def validate_tip_unit(value):
    try:
        if isinstance(value, str) and len(value) <= 20:
            unit = Decimal(value)
            if unit.is_finite() and Decimal('.01') <= unit <= 1000000:
                return
    except InvalidOperation:
        pass
    raise ValueError('Invalid unit')


def bonus_amount(rows, kind, quantity):
    return sum(int(quantity // Decimal(row['unit'])) * row['reps']
               for row in rows if row['enabled'] and row['kind'] == kind)


def has_bonus(rules, kind):
    return any(row['kind'] == kind and row['enabled'] for row in rules.get('bonuses', ()))
