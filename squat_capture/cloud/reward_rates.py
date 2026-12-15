"""Save reward settings and quick edits in one transaction."""
import json

from squat_capture.cloud.donations import PROVIDERS


RULE_AMOUNTS = frozenset({
    'sub_reps', 'gift_reps', 'bits_reps', 'bits_bundle_reps', 'reward_reps', 'fries_reps',
})


def save_reward_rules(store, donations, uid, payload):
    values = dict(payload)
    tips = values.pop('tip_rates', {})
    with store.connection() as db:
        db.execute('BEGIN IMMEDIATE')
        rules = store.write_rules(db, uid, values)
        donations.write_rates(db, uid, tips)
    return {'rules': rules, 'donations': donations.public(uid)}


def save_reward_rates(store, uid, amounts):
    if not isinstance(amounts, dict) or not amounts or amounts.keys() - (RULE_AMOUNTS | set(PROVIDERS)):
        raise ValueError('Unexpected reward amounts')
    with store.connection() as db:
        db.execute('BEGIN IMMEDIATE')
        rules = store.read_rules(db, uid)
        for key in amounts.keys() & RULE_AMOUNTS:
            value = amounts[key]
            # A quick edit to zero pauses only this row, keeping its saved rate.
            if key in ('sub_reps', 'gift_reps', 'bits_reps', 'bits_bundle_reps') and type(value) is int and value == 0:
                rules[key.removesuffix('_reps') + '_enabled'] = False
            else:
                rules[key] = value
        store.write_rules(db, uid, rules)
        for source in amounts.keys() & set(PROVIDERS):
            rate = amounts[source]
            if type(rate) is not int or not 1 <= rate <= 100000:
                raise ValueError('Invalid donation squat count')
            row = db.execute('SELECT config FROM donation_settings WHERE user_id=? AND source=?',
                             (uid, source)).fetchone()
            if not row:
                raise ValueError('Donation integration is not configured')
            config = json.loads(store.cipher.decrypt(row['config']))
            config['squats'] = rate
            db.execute('UPDATE donation_settings SET config=? WHERE user_id=? AND source=?',
                       (store.cipher.encrypt(json.dumps(config).encode()), uid, source))
    return {'ok': True}
