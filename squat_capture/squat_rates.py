"""Squat rate calculations shared by local and cloud counting."""
from decimal import Decimal


MAX_OWED = 1_000_000_000
DEFAULT_SQUATS_PER_USD = 2


def number(value):
    result = Decimal(str(value))
    if not result.is_finite() or not 0 <= result <= MAX_OWED:
        raise ValueError("Amount must be finite and between 0 and 1,000,000,000")
    return result


def bits_squats(amount, unit, squats, bundle_unit=1000, bundle_squats=0):
    """Apply bundles first, then base units, with no carry between events."""
    fields = [number(value) for value in (amount, unit, squats, bundle_unit, bundle_squats)]
    if any(value != value.to_integral_value() for value in fields):
        raise ValueError("Bits rules require whole numbers")
    amount, unit, squats, bundle_unit, bundle_squats = map(int, fields)
    if unit < 1 or bundle_unit < 1:
        raise ValueError("Bits units must be positive")
    if bundle_squats and (bundle_unit <= unit or bundle_unit % unit):
        raise ValueError("Bits bundle must be a larger multiple of the base unit")
    if not squats:
        return 0
    bundles, remainder = divmod(amount, bundle_unit) if bundle_squats else (0, amount)
    return bundles * bundle_squats + (remainder // unit) * squats
