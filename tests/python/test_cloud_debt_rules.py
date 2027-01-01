"""Debt policies can be tested without Twitch, SQLite, or credentials."""
import unittest
from decimal import Decimal

from squat_capture.cloud.rewards.rules.debt_rules import (
    DebtChange, DebtEvent, DebtNotification, donation_change, event_change, settle_tip, validated_rules,
)
from squat_capture.cloud.rewards.settlement.event_settlement import plan_settlement, settle_event
from squat_capture.cloud.integrations.twitch.renewals.subscription_rules import RESUBSCRIPTION, SUBSCRIPTION


class DebtRulesTests(unittest.TestCase):
    rules = {
        'reward_id': 'order', 'reward_reps': 10, 'fries_reward_id': 'fries', 'fries_reps': 2,
        'sub_reps': 5, 'gift_reps': 5, 'bits_unit': 500, 'bits_reps': 10,
        'bits_bundle_unit': 1000, 'bits_bundle_reps': 30,
    }

    def test_channel_rewards_by_mode(self):
        for mode, order in (
            ('legacy', DebtChange(queue_target=10)),
            ('paid', DebtChange()),
            ('points', DebtChange(amount=10, points_order=True)),
            ('both', DebtChange(amount=10, points_order=True)),
        ):
            with self.subTest(mode=mode):
                rules = {**self.rules, 'trigger_mode': mode}
                self.assertEqual(event_change(DebtEvent('reward', reward_id='order'), rules, 1), order)
                fries = DebtEvent('reward', reward_id='fries')
                self.assertEqual(event_change(fries, rules, 1), DebtChange(amount=-1, fries=True))
                self.assertEqual(event_change(fries, rules, 0), DebtChange(fries=True))

    def test_paid_events_by_mode(self):
        for event, amount in (
            (DebtEvent('subscription'), 5),
            (DebtEvent('subscription', is_gift=True), 0),
            (DebtEvent('gift', quantity=3), 15),
            (DebtEvent('bits', quantity=1500), 40),
        ):
            with self.subTest(event=event):
                self.assertEqual(event_change(event, {**self.rules, 'trigger_mode':'both'}, 0).amount, amount)
                self.assertEqual(event_change(event, {**self.rules, 'trigger_mode':'points'}, 0), DebtChange())

    def test_donation_credit_and_zero_receipt_in_points_mode(self):
        config = {'enabled':True, 'currency':'USD', 'unit':'2.50', 'squats':3}
        self.assertEqual(donation_change(Decimal('6.99'), 'USD', config, 'both'), (6, True))
        self.assertEqual(donation_change(Decimal('6.99'), 'USD', config, 'points'), (0, False))
        self.assertIsNone(donation_change(Decimal('6.99'), 'EUR', config, 'both'))

    def test_tip_limits_allocate_base_first_and_keep_both_causes(self):
        config = dict(enabled=True, unit='0.1', currency='EUR', squats=2, per_tip_limit=8, daily_limit=10)
        bonus = dict(enabled=True, kind='streamlabs', unit='0.30', reps=3)

        def settle(used=0, mode='both', **patch):
            return settle_tip(Decimal('0.30'), 'EUR', {**config, **patch}, mode, source='streamlabs',
                              bonuses=[bonus], daily_used=used)

        for used, expected in [(0, (6, 2)), (3, (6, 1)), (6, (4, 0)), (10, (0, 0)), (20, (0, 0))]:
            result = settle(used)
            self.assertEqual((result.base, result.bonus), expected)
            self.assertEqual(result.gross, 9)
            self.assertTrue(result.per_tip_capped)
            self.assertEqual(result.daily_capped, used > 2)
        self.assertEqual(settle(12, daily_limit=0, per_tip_limit=0).amount, 9)
        self.assertEqual(settle(rate_enabled=False).bonus, 3)
        self.assertEqual(settle(rate_enabled=False).base, 0)
        self.assertFalse(settle(mode='points').paid)
        self.assertIsNone(settle(enabled=False))
        self.assertIsNone(settle(currency='USD'))

    def test_legacy_bits_premium_and_explicit_bonus_are_each_counted_once(self):
        rules = dict(self.rules, trigger_mode='both', bonuses=[dict(kind='bits', enabled=True, unit=500, reps=1)])
        result = event_change(DebtEvent('bits', quantity=1500), rules, 0)
        self.assertEqual((result.amount, result.bonus), (43, 13))

    def test_only_accepted_redemptions_consume_daily_quota_and_advance_batches(self):
        rules = dict(self.rules, trigger_mode='both', reward_unit=2, reward_daily_limit=1)
        event = DebtEvent('reward', reward_id='order')
        change = event_change(event, rules, 0)
        with self.assertRaisesRegex(ValueError, 'Missing redemption'):
            plan_settlement(DebtNotification('r', 'points', event), change, rules)
        plan = plan_settlement(DebtNotification('r', 'points', event, viewer_id='42', redeemed_at=0), change, rules)
        first = settle_event(plan, used=0, paired=False, progress=0)
        self.assertEqual((first.change.amount, first.record_usage, first.progress), (0, True, 1))
        blocked = settle_event(plan, used=1, paired=False, progress=1)
        self.assertEqual((blocked.change.amount, blocked.record_usage, blocked.progress), (0, False, None))
        second = settle_event(plan, used=0, paired=False, progress=1)
        self.assertEqual((second.change.amount, second.record_usage, second.progress), (10, True, 0))

    def test_paired_resub_skips_even_a_ready_batch(self):
        event = DebtEvent('subscription')
        notice = DebtNotification('s', RESUBSCRIPTION, event, support_viewer_id='42', subscription_tier='1000')
        plan = plan_settlement(notice, DebtChange(amount=5), dict(sub_unit=2))
        self.assertEqual(plan.counterpart, SUBSCRIPTION)
        result = settle_event(plan, used=0, paired=True, progress=1)
        self.assertEqual(result.change, DebtChange())
        self.assertIsNone(result.progress)

    def test_older_rule_payload_keeps_fries_and_bundle_settings(self):
        saved = {**self.rules, 'trigger_mode':'paid'}
        old_fields = ('reward_id', 'reward_reps', 'sub_reps', 'gift_reps', 'bits_unit', 'bits_reps')
        payload = {key:saved[key] for key in old_fields}
        self.assertEqual(validated_rules(payload, saved), {**saved, 'reward_daily_limit': 0})
        with self.assertRaisesRegex(ValueError, 'different Channel Points reward'):
            validated_rules({**payload, 'fries_reward_id':'order'}, saved)
