import unittest
from unittest.mock import patch

import report


class ReportTest(unittest.TestCase):
    def setUp(self):
        self.clock = report.parse('2026-12-21T15:32:00Z')
        self.end = self.clock.replace(minute=0) - report.HOUR
        self.points = [{'timestamp': (self.end - report.HOUR * i).isoformat(), 'value': 3}
                       for i in range(-1, 495)]
        self.total = {'labels': [{'field': 'trafficSource', 'value': 'total'}],
                      'unit': 'mb', 'values': self.points}
        self.rows = [self.total, dict(self.total, labels=[{'field': 'trafficSource', 'value': 'http'}])]

    def test_deduplicates_and_excludes_incomplete_and_previous_month(self):
        self.points.append(self.points[1])
        self.points[0]['value'] = 1000
        self.points[-2]['value'] = 1000
        text = report.report(self.rows, self.clock, False)
        for expected in ('48/48', '144.00 MB', '3.00 MB/', '2.11 GB', '2.18 GB', '3382.0 MB'):
            self.assertIn(expected, text)

    def test_gap_does_not_lower_rate_or_promise_headroom(self):
        self.points.pop(7)
        text = report.report(self.rows, self.clock, True)
        for expected in ('47/48', '3.00 MB/', '数据不完整', '服务当前已暂停'):
            self.assertIn(expected, text)
        self.assertNotIn('还剩', text)
        self.assertIn('余量上限', text)

    def test_no_rate_division_at_zero_or_before_first_monthly_sample(self):
        for p in self.points:
            p['value'] = 0
        self.assertIn('0.00 MB/', report.report(self.rows, self.clock, False))
        self.assertIn('本月还没有', report.report(
            self.rows, report.parse('2026-12-01T01:10:00Z'), False))

    def test_reject_bad_series(self):
        for row in (dict(self.total, unit='bytes'), dict(self.total, values=[]),
                    dict(self.total, values=[dict(self.points[1], value=-1)]),
                    dict(self.total, values=[self.points[1], dict(self.points[1], value=8)])):
            with self.assertRaises(ValueError):
                report.report([row], self.clock, False)

    def test_only_get_service_and_bandwidth(self):
        with patch.dict('os.environ', SERVICE_ID='srv-test', GUARD_KEY='offline'), \
                patch('guard.request', return_value={'id': 'srv-test', 'name': 'exerfries',
                      'type': 'web_service', 'serviceDetails': {'url': 'https://exerfries.onrender.com'},
                      'suspended': 'not_suspended'}) as service, \
                patch('report.request', return_value=self.rows) as metrics:
            report.fetch(self.clock)
            service.assert_called_once_with(report.RENDER + '/services/srv-test', 'offline')
            metrics.assert_called_once_with(report.RENDER + '/metrics/bandwidth-sources?'
                                            'resource=srv-test&startTime=2026-12-01T00%3A00%3A00Z', 'offline')

    def test_distinguish_guard_and_allowance(self):
        self.assertIn('预计够用', report.forecast(6, 31))
        self.assertIn('可能触发保护', report.forecast(6.7, 31))
        self.assertIn('预计超过额度', report.forecast(7, 31))
