"""Debt policies can be tested without Twitch, SQLite, or credentials."""
import unittest
from decimal import Decimal

from squat_capture.cloud.debt_rules import DebtChange, DebtEvent, donation_change, event_change, validated_rules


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

    def test_older_rule_payload_keeps_fries_and_bundle_settings(self):
        saved = {**self.rules, 'trigger_mode':'paid'}
        old_fields = ('reward_id', 'reward_reps', 'sub_reps', 'gift_reps', 'bits_unit', 'bits_reps')
        payload = {key:saved[key] for key in old_fields}
        self.assertEqual(validated_rules(payload, saved), {**saved, 'reward_daily_limit': 0})
        with self.assertRaisesRegex(ValueError, 'different Channel Points reward'):
            validated_rules({**payload, 'fries_reward_id':'order'}, saved)
