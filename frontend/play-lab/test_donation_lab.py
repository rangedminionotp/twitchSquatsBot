import json
import unittest
from uuid import uuid4

from donation_lab import Lab, RewardConflict


class PlayDonations(unittest.TestCase):
    def setUp(self):
        self.lab = Lab()
        self.addCleanup(self.lab.folder.cleanup)
        self.key = str(uuid4())
        self.settings = self.read()

    def read(self):
        return self.lab.call(dict(action='read', id=self.key))['settings']

    def edit(self, draft):
        result = self.lab.call(dict(action='edit', id=self.key, draft=draft,
                                    revision=draft['revision']))
        self.settings = result['settings']

    def tip(self, amount, event=None):
        return self.lab.call(dict(action='simulate', id=self.key, amount=amount,
                                  revision=self.settings['revision'], event=event or str(uuid4())))['receipt']

    def test_real_destination_and_disposable_accounts(self):
        self.assertEqual(self.settings['url'], 'https://streamlabs.com/nannersowo/tip')
        self.assertNotIn('token', json.dumps(self.settings))
        self.assertNotIn('offline-placeholder', json.dumps(self.settings))
        key = str(uuid4())
        self.assertEqual(self.tip('500', key)['added'], 1000)
        self.assertEqual(self.tip('500.00', key)['added'], 1000)
        with self.assertRaises(ValueError):
            self.tip('50', key)
        self.assertEqual(self.read()['used'], 1000)
        self.key = str(uuid4())
        self.assertEqual(self.read()['used'], 0)

    def test_caps_bonus_and_revision(self):
        first = self.settings
        self.edit(dict(first, rate=dict(first['rate'], unit='2.5', squats=3, per_tip_limit=15,
                                        daily_limit=17),
                       bonuses=[dict(unit='10', reps=5, enabled=True)]))
        with self.assertRaises(RewardConflict):
            self.edit(first)
        receipt = self.tip('10')
        self.assertEqual((receipt['base'], receipt['bonus'], receipt['added']), (12, 3, 15))
        self.assertTrue(receipt['capped'])
        self.assertEqual(self.tip('10')['added'], 2)
        self.assertEqual(self.tip('10')['added'], 0)
        self.assertEqual(self.read()['used'], 17)

    def test_no_base_and_paused(self):
        self.edit(dict(self.settings, rate=dict(self.settings['rate'], rate_enabled=False),
                       bonuses=[dict(unit='10', reps=5, enabled=True)]))
        self.assertEqual(self.tip('10.01')['added'], 5)
        self.edit(dict(self.settings, mode='points'))
        with self.assertRaises(ValueError):
            self.tip('10')
        self.edit(dict(self.settings, mode='both', rate=dict(self.settings['rate'], enabled=False)))
        with self.assertRaises(ValueError):
            self.tip('10')
        self.assertEqual(self.read()['used'], 5)

    def test_invalid_edit_rolls_back_and_invalid_tips_are_ignored(self):
        with self.assertRaises(ValueError):
            self.edit(dict(self.settings, rate=dict(self.settings['rate'], squats=99),
                           bonuses=[dict(unit='0', reps=5, enabled=True)]))
        for amount in ('1.001', '0.99', '0', '-123', '1e5', '1000000.01', 'NaN'):
            with self.assertRaises(ValueError):
                self.tip(amount)
        self.assertEqual(self.read(), self.settings)

    def test_lost_response_recovered_after_settings_change(self):
        request = dict(id=self.key, action='simulate', event=str(uuid4()),
                       amount='5', revision=self.settings['revision'])
        first = self.lab.call(request)
        self.edit(dict(self.settings, mode='points'))
        replay = self.lab.call(request)
        self.assertEqual(replay['receipt'], first['receipt'])
        self.assertEqual(replay['settings']['used'], first['receipt']['added'])
        with self.assertRaises(RewardConflict):
            self.lab.call(dict(request, event=str(uuid4())))
