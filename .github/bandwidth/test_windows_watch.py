import json
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import guard
import windows_watch as watch


class FallbackTests(unittest.TestCase):
    def test_live_mode_needs_permission_and_valid_actor(self):
        for event, actor, can_act in [('workflow_dispatch', 'rangedminionotp', False),
                                      ('schedule', 'rangedminionotp', True),
                                      ('repository_dispatch', 'rangedminionotp', True),
                                      ('repository_dispatch', 'other', False),
                                      ('push', 'rangedminionotp', False)]:
            env = dict(GITHUB_EVENT_NAME=event, GITHUB_ACTOR=actor, ENABLED='0')
            self.assertFalse(guard.automatic(env))
            self.assertEqual(guard.automatic(dict(env, ENABLED='1')), can_act)

    def test_recent_automatic_run_suppresses_fallback(self):
        now = datetime.now(timezone.utc)
        row = dict(headBranch='main', status='completed', conclusion='success',
                   event='schedule', createdAt=(now-timedelta(minutes=8)).isoformat())
        self.assertFalse(watch.needed([row], now))
        self.assertFalse(watch.needed([dict(row, event='repository_dispatch')], now))
        self.assertTrue(watch.needed([dict(row, event='workflow_dispatch')], now))
        self.assertTrue(watch.needed([dict(row, conclusion='failure')], now))
        self.assertTrue(watch.needed([dict(row, headBranch='dev')], now))
        self.assertTrue(watch.needed([row], now+timedelta(minutes=2)))
        self.assertFalse(watch.needed([dict(row, status='in_progress',
                                           createdAt=now.isoformat(), conclusion=None)], now))

    def test_only_dispatch_when_needed(self):
        with patch('windows_watch.gh', return_value=json.dumps([])) as cli:
            self.assertEqual(watch.check(), 'dispatched')
            self.assertEqual(cli.call_args.args[-1], 'event_type=exerfries-bandwidth-fallback')
        with patch('windows_watch.gh', side_effect=OSError) as cli:
            with self.assertRaises(OSError):
                watch.check()
            cli.assert_called_once()
