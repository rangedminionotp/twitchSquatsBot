"""Reward use cases. The repository owns locking, storage and credentials."""
import hashlib
import json

from squat_capture.cloud.rewards.rules.bonus_rules import PROVIDERS


RULE_AMOUNTS = frozenset({
    'sub_reps', 'gift_reps', 'bits_reps', 'bits_bundle_reps', 'reward_reps', 'fries_reps',
})


class RewardConflict(Exception):
    """An editor is trying to save an outdated channel configuration."""


def snapshot(uid, rules, donations):
    # Scope the revision to editable state. Streaming activity must not invalidate a draft.
    content = json.dumps([uid, rules, donations], sort_keys=True, separators=(',', ':'))
    return {'rules': rules, 'donations': donations,
            'rules_revision': hashlib.sha256(content.encode()).hexdigest()}


def quick_changes(rules, donations, amounts):
    if not isinstance(amounts, dict) or not amounts or amounts.keys() - (RULE_AMOUNTS | set(PROVIDERS)):
        raise ValueError('Unexpected reward amounts')
    updated = dict(rules)
    for key in amounts.keys() & RULE_AMOUNTS:
        value = amounts[key]
        if key in ('sub_reps', 'gift_reps', 'bits_reps', 'bits_bundle_reps') and type(value) is int and value == 0:
            updated[key.removesuffix('_reps') + '_enabled'] = False
        else:
            updated[key] = value
    tips = {}
    for source in amounts.keys() & set(PROVIDERS):
        config = donations[source]
        if not config['token_configured']:
            raise ValueError('Donation integration is not configured')
        tips[source] = {key: config[key] for key in ('unit', 'rate_enabled', 'currency')}
        tips[source]['squats'] = amounts[source]
    return updated, tips


class RewardSettings:
    def __init__(self, repository):
        self.repository = repository

    def read(self, uid):
        with self.repository.transaction(uid) as channel:
            return snapshot(uid, *channel.read())

    def _edit(self, uid, revision, apply):
        with self.repository.transaction(uid, edit=True) as channel:
            rules, donations = channel.read()
            if revision != snapshot(uid, rules, donations)['rules_revision']:
                raise RewardConflict('Reward settings changed. Reload the latest settings before saving.')
            apply(channel, rules, donations)
            return snapshot(uid, *channel.read())

    def save_rules(self, uid, payload):
        values = dict(payload)
        revision = values.pop('rules_revision', None)
        tips = values.pop('tip_rates', {})
        return self._edit(uid, revision, lambda channel, *_: channel.save(values, tips))

    def save_rates(self, uid, amounts, rules_revision):
        def change(channel, rules, donations):
            channel.save(*quick_changes(rules, donations, amounts))
        return {'ok': True, **self._edit(uid, rules_revision, change)}

    def configure(self, uid, source, settings, rules_revision):
        def change(channel, *_):
            # Streamlabs credentials only enter through the channel-verified OAuth callback.
            if source == 'streamlabs' and settings.get('token'):
                raise ValueError('Connect with Streamlabs before enabling tips.')
            channel.configure(source, settings)
        return self._edit(uid, rules_revision, change)
