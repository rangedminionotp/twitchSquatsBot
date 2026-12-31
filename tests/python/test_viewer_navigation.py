import unittest
from types import SimpleNamespace
from unittest.mock import Mock

from squat_capture.cloud.viewer_navigation import viewer_navigation


class ViewerNavigationTests(unittest.TestCase):
    def setUp(self):
        self.config = SimpleNamespace(community_owner_id='11', viewer_share_board=False, viewer_tip_url='')
        self.store = Mock()
        self.boards = Mock()
        self.links = viewer_navigation(self.config, self.boards, self.store)
        self.data = {'channel': 'Streamer', 'community_total': 9}

    def test_off_preserves_existing_response_and_skips_lookups(self):
        self.assertIs(self.links(self.data), self.data)
        self.boards.share_link.assert_not_called()
        self.store.profile.assert_not_called()

    def test_share_activity_and_revocation(self):
        self.config.viewer_share_board = True
        self.boards.share_link.return_value = {'path': '/leaderboard/id', 'activity': False}
        self.store.profile.return_value = dict(login='Streamer', owed=0, secret='private')
        self.assertEqual(self.links(self.data)['navigation'],
                         {'board': '/leaderboard/id', 'activity': False, 'owed': 0})
        self.boards.share_link.assert_called_once_with('11', 'status')
        self.boards.share_link.return_value['activity'] = True
        self.assertTrue(self.links(self.data)['navigation']['activity'])
        self.boards.share_link.return_value['path'] = None
        self.assertIs(self.links(self.data), self.data)

    def test_rules_only_share_enabled_base_rates_and_explicit_payee(self):
        self.config.viewer_share_rules = True
        self.store.rules.return_value = dict(trigger_mode='both', reward_id='private', fries_reward_id='',
            sub_reps=5, gift_reps=8, gift_enabled=False, reward_reps=2, reward_unit=3)
        donations = Mock()
        donations.public.return_value = {'streamlabs':dict(enabled=True, rate_enabled=True,
            currency='USD', unit='2', squats=7, per_tip_limit=0, daily_limit=0, token='secret')}
        links = viewer_navigation(self.config, self.boards, self.store, donations)
        self.assertEqual(links(self.data)['navigation']['rates'],[
            dict(kind='sub',unit=1,squats=5), dict(kind='reward',unit=3,squats=2)])
        donations.public.assert_not_called()
        self.config.viewer_tip_url = 'https://streamlabs.com/streamer/tip'
        self.assertEqual(links(self.data)['navigation']['rates'][-1],
                         dict(kind='tip',unit='2',squats=7,currency='USD',limit=0,daily=0))
        self.config.viewer_share_rules = False
        self.assertNotIn('rates',links(self.data)['navigation'])

    def test_support_only_for_explicit_matching_destination(self):
        for url in ['https://streamlabs.com/other/tip', 'https://streamlabs.com.evil/streamer/tip',
                    'http://streamlabs.com/streamer/tip', 'https://streamlabs.com/streamer/tip?amount=1']:
            self.config.viewer_tip_url = url
            self.assertIs(self.links(self.data), self.data)
        self.config.viewer_tip_url = 'https://streamlabs.com/streamer/tip'
        self.assertEqual(self.links(self.data)['navigation'], {'support': self.config.viewer_tip_url})
        self.config.community_owner_id = ''
        self.assertIs(self.links(self.data), self.data)

