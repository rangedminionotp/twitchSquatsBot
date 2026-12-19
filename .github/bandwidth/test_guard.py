import unittest
from datetime import datetime
from io import BytesIO
from unittest.mock import patch
from urllib.error import HTTPError

import guard


class GuardTest(unittest.TestCase):
    def setUp(self):
        self.guard = guard.Guard('srv-test', 'local-only', 'offline')
        self.dec = datetime(2026, 12, 31, 23, 57, tzinfo=guard.UTC)
        self.jan = datetime(2027, 1, 1, 0, 4, tzinfo=guard.UTC)
        self.clock = self.mock('guard.now', return_value=self.dec)
        self.mock('guard.time.sleep')
        self.api = self.mock('guard.request')
        self.metric = self.mock('guard.Guard.metric_hit', return_value=False)
        self.site = self.mock('guard.at_limit', return_value=True)
        self.live = {'suspended': 'not_suspended', 'suspenders': []}
        self.stop = {'suspended': 'suspended', 'suspenders': ['user']}
        self.event = {'id': 'pause1', 'timestamp': self.dec.isoformat()}
        self.service = self.mock('guard.Guard.service', return_value=self.live)
        self.pause = self.mock('guard.Guard.last_pause', return_value=None)

    def mock(self, name, **args):
        p = patch(name, **args)
        self.addCleanup(p.stop)
        return p.start()

    def test_normal_and_manual_runs_never_write(self):
        self.guard.run(False)
        self.site.return_value = False
        self.guard.run(True)
        self.api.assert_not_called()

    def test_provider_backs_up_origin(self):
        self.site.return_value = False
        self.metric.return_value = True
        self.service.side_effect = [self.live, self.live, self.stop]
        self.pause.side_effect = [None, self.event]
        self.assertEqual(self.guard.run(True), self.guard.receipt(self.event))

    def test_network_error_alone_never_suspends(self):
        self.site.side_effect = TimeoutError()
        with self.assertRaises(TimeoutError):
            self.guard.run(True)
        self.api.assert_not_called()

    def test_pause_duplicate_and_resume_across_year(self):
        self.service.side_effect = [self.live, self.live, self.stop, self.stop,
                                    self.stop, self.stop, self.live]
        self.pause.side_effect = [None, self.event, self.event, self.event, self.event]
        receipt = self.guard.run(True)
        self.api.assert_called_once_with(self.guard.base + '/suspend', 'local-only', 'POST')
        self.guard.run(True)
        self.api.assert_called_once()
        self.clock.return_value = self.jan
        self.api.side_effect = [self.artifact(receipt), None, {'ok': True}]
        self.guard.run(True)
        self.assertEqual([a.args[0] for a in self.api.call_args_list if len(a.args) == 3],
                         [self.guard.base + '/suspend', self.guard.base + '/resume'])

    def artifact(self, name):
        return {'artifacts': [{'name': name, 'expired': False, 'workflow_run': {'head_branch': 'main'}}]}

    def test_manual_suspension_and_replacement(self):
        self.clock.return_value = self.jan
        self.service.return_value = self.stop
        self.pause.return_value = dict(self.event, id='manual')
        self.api.return_value = self.artifact(self.guard.receipt(self.event))
        self.guard.run(True)
        self.api.assert_called_once()
        self.assertEqual(len(self.api.call_args.args), 2)

    def test_billing_and_multiple_reasons(self):
        self.clock.return_value = self.jan
        self.pause.return_value = self.event
        for reasons in (['billing'], ['user', 'billing'], [], ['unknown']):
            self.service.return_value = dict(self.stop, suspenders=reasons)
            self.guard.run(True)
        self.api.assert_not_called()

    def test_unknown_service_or_recent_change(self):
        self.service.side_effect = [self.live, self.stop]
        self.guard.run(True)
        self.api.assert_not_called()

    def test_new_manual_pause_during_resume(self):
        self.clock.return_value = self.jan
        self.pause.side_effect = [self.event, dict(self.event, id='manual')]
        self.service.return_value = self.stop
        self.api.return_value = self.artifact(self.guard.receipt(self.event))
        with self.assertRaises(RuntimeError):
            self.guard.run(True)
        self.api.assert_called_once()

    def test_unconfirmed_suspend_never_marks(self):
        with self.assertRaises(RuntimeError):
            self.guard.run(True)
        self.api.assert_called_once()

    def test_rollover_during_check(self):
        self.clock.side_effect = [self.dec, self.jan]
        self.guard.run(True)
        self.api.assert_not_called()


class SignalTest(unittest.TestCase):
    def test_clock_requires_bot_first_attempt_and_both_switches(self):
        env = dict(GITHUB_EVENT_NAME='workflow_dispatch', GITHUB_ACTOR='github-actions[bot]',
                   SOURCE='clock', CLOCK='1', ENABLED='1', GITHUB_RUN_ATTEMPT='1')
        self.assertTrue(guard.automatic(env))
        for key, val in [('GITHUB_ACTOR', 'rangedminionotp'), ('SOURCE', 'readonly'),
                         ('CLOCK', '0'), ('ENABLED', '0'), ('GITHUB_RUN_ATTEMPT', '2'),
                         ('GITHUB_EVENT_NAME', 'push')]:
            self.assertFalse(guard.automatic({**env, key: val}))
            self.assertFalse(guard.automatic({k: v for k, v in env.items() if k != key}))

    def test_render_units_duplicates_and_month_boundary(self):
        instant = datetime(2027, 1, 2, tzinfo=guard.UTC)
        row = {'unit': 'mb', 'labels': [{'field': 'trafficSource', 'value': 'total'}],
               'values': [{'timestamp': '2026-12-31T23:00:00Z', 'value': 4900},
                          {'timestamp': '2027-01-01T00:00:00Z', 'value': 4863}]}
        row['values'].append(dict(row['values'][-1]))
        http = dict(row, labels=[{'field': 'trafficSource', 'value': 'http'}])
        self.assertFalse(guard.render_limit([row, http], instant))
        row['values'].append({'timestamp': '2027-01-01T01:00:00Z', 'value': 1})
        self.assertTrue(guard.render_limit([row, http], instant))
        with self.assertRaises(ValueError):
            guard.render_limit([dict(row, unit='byte')], instant)

    def test_only_exact_signal(self):
        with patch('guard.build_opener') as op:
            for code, flag, body, valid in [(503, '1', b'Temporarily paused for bandwidth protection.', True),
                                            (503, '1', b'unrelated', False), (503, None, b'', False),
                                            (500, '1', b'', False)]:
                op.return_value.open.side_effect = HTTPError(guard.SITE, code, '', {
                    'X-Exerfries-Paused': flag}, BytesIO(body))
                if valid:
                    self.assertTrue(guard.at_limit())
                else:
                    with self.assertRaises(HTTPError):
                        guard.at_limit()

    def test_service_identity(self):
        g = guard.Guard('srv-test', 'local-only', 'offline')
        with patch('guard.request', return_value={'id': 'srv-other'}):
            with self.assertRaises(RuntimeError):
                g.service()
