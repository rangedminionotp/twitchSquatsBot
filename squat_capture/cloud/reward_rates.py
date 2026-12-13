"""Save quick edits to reward amounts in one transaction."""
import json

from squat_capture.cloud.donations import PROVIDERS


RULE_AMOUNTS = frozenset({
    'sub_reps', 'gift_reps', 'bits_reps', 'bits_bundle_reps', 'reward_reps', 'fries_reps',
})


def save_reward_rates(store, uid, amounts):
    if not isinstance(amounts, dict) or not amounts or amounts.keys() - (RULE_AMOUNTS | set(PROVIDERS)):
        raise ValueError('Unexpected reward amounts')
    with store.connection() as db:
        db.execute('BEGIN IMMEDIATE')
        db.execute('INSERT OR IGNORE INTO rules(user_id) VALUES(?)', (uid,))
        rules = dict(db.execute('SELECT * FROM rules WHERE user_id=?', (uid,)).fetchone())
        rules.pop('user_id')
        rules.update({key: amounts[key] for key in amounts.keys() & RULE_AMOUNTS})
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
