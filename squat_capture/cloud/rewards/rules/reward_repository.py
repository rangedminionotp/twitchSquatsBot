"""SQLite adapter for reading and committing one channel's reward configuration."""
import json
from contextlib import contextmanager

from squat_capture.cloud.rewards.rules.debt_rules import RULE_SWITCHES, validated_rules


def read_rules(db, uid):
    row = db.execute('SELECT * FROM rules WHERE user_id=?', (uid,)).fetchone()
    if not row:
        db.execute('INSERT OR IGNORE INTO rules(user_id) VALUES(?)', (uid,))
        row = db.execute('SELECT * FROM rules WHERE user_id=?', (uid,)).fetchone()
    row = dict(row)
    row.pop('user_id')
    for key in RULE_SWITCHES:
        row[key] = bool(row[key])
    row['bonuses'] = json.loads(row['bonuses'])
    return row


def write_rules(db, uid, values):
    saved = read_rules(db, uid)
    values = validated_rules(values, saved)
    if values['trigger_mode'] == 'points' or not values['sub_enabled'] or not values['sub_reps']:
        db.execute('DELETE FROM subscription_checks WHERE user_id=?', (uid,))
    if db.execute('SELECT 1 FROM interaction_bindings WHERE user_id=? AND reward_id IN (?,?)',
                  (uid, values['reward_id'], values['fries_reward_id'])).fetchone():
        raise ValueError('This Twitch reward is already linked to another challenge.')
    for kind, binding in [('sub', None), ('reward', 'reward_id'), ('fries', 'fries_reward_id')]:
        unit = kind + '_unit'
        if values[unit] != saved[unit] or (binding and values[binding] != saved[binding]):
            db.execute('DELETE FROM reward_batches WHERE user_id=? AND kind=?', (uid, kind))
    db.execute('UPDATE rules SET reward_id=:reward_id,reward_reps=:reward_reps,sub_reps=:sub_reps,'
                   'gift_reps=:gift_reps,bits_unit=:bits_unit,bits_reps=:bits_reps,bits_bundle_unit=:bits_bundle_unit,'
                   'bits_bundle_reps=:bits_bundle_reps,trigger_mode=:trigger_mode,fries_reward_id=:fries_reward_id,'
                   'fries_reps=:fries_reps,reward_daily_limit=:reward_daily_limit,'
                   'sub_enabled=:sub_enabled,gift_enabled=:gift_enabled,bits_enabled=:bits_enabled,'
                   'bits_bundle_enabled=:bits_bundle_enabled,reward_enabled=:reward_enabled,'
                   'sub_unit=:sub_unit,gift_unit=:gift_unit,reward_unit=:reward_unit,fries_unit=:fries_unit,'
                   'bonuses=:bonuses,fries_enabled=:fries_enabled WHERE user_id=:uid',
                   {**values, 'bonuses':json.dumps(values['bonuses']), 'uid': uid})
    return values


class RewardRepository:
    def __init__(self, connection, donations):
        self.connection = connection
        self.donations = donations

    @contextmanager
    def transaction(self, uid, *, edit=False):
        with self.connection() as db:
            db.execute('BEGIN IMMEDIATE' if edit else 'BEGIN')
            yield ChannelRewards(db, uid, self.donations)


class ChannelRewards:
    def __init__(self, db, uid, donations):
        self.db, self.uid, self.donations = db, uid, donations

    def read(self):
        return read_rules(self.db, self.uid), self.donations.public_in(self.db, self.uid)

    def save(self, rules, tips):
        write_rules(self.db, self.uid, rules)
        self.donations.write_rates(self.db, self.uid, tips)

    def configure(self, source, settings):
        self.donations.write_settings(self.db, self.uid, source, settings)
