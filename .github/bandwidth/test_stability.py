import unittest
from datetime import timedelta
from unittest.mock import patch

import stability as s


def at(minutes):
    return s.START + timedelta(minutes=minutes)


def row(rid, minute, timer=False):
    return dict(id=rid, event='workflow_dispatch', status='completed', conclusion='success',
                actor={'login': s.BOT}, run_attempt=1,
                display_title='Guard clock · protect' if timer else 'Bandwidth check · clock',
                created_at=at(minute - 10 if timer else minute).isoformat(),
                updated_at=at(minute).isoformat(), checked=at(minute))


class StabilityTests(unittest.TestCase):
    def test_clean_with_waiting_timer_and_manual_probe(self):
        timers = [row(1, 10, True), row(2, 20.5, True), dict(row(3, 31, True), status='waiting')]
        guards = [row(4, 10), row(5, 20.5), dict(row(6, 11), display_title='Bandwidth check · readonly')]
        text = s.summarize(timers, guards, at(0), at(29))
        self.assertIn('自动触发 2 次', text)
        self.assertIn('平均间隔 10分30秒', text)
        self.assertIn('未发现异常', text)

    def test_missing_with_native_backup_is_not_an_outage(self):
        timers = [row(1, 10, True), row(2, 20, True)]
        text = s.summarize(timers, [row(3, 10), dict(row(4, 20), event='schedule')], at(0), at(25))
        self.assertIn('未匹配检查的计时器 1', text)
        self.assertIn('长空档 0', text)

    def test_duplicate_and_missing_and_unfinished_tail(self):
        text = s.summarize([row(1, 10, True), row(2, 20, True)],
                           [row(3, 10), row(4, 11)], at(0), at(28))
        for part in ['疑似额外触发 1', '短间隔 1', '长空档 1', '未匹配检查的计时器 1']:
            self.assertIn(part, text)

    def test_late_failed_retry_and_queue(self):
        guards = [row(3, 10), dict(row(4, 20), conclusion='failure', checked=None, run_attempt=2),
                  dict(row(5, 30), checked=at(36))]
        text = s.summarize([row(i, i * 10, True) for i in (1, 2, 3)], guards, at(0), at(37))
        for part in ['重跑', 'failure', '最长 26分00秒', '触发后超过 5 分钟', '长空档 1']:
            self.assertIn(part, text)

    def test_empty_is_not_healthy(self):
        self.assertIn('长空档 1', s.summarize([], [], at(0), at(30)))

    def test_pagination_and_deduplication(self):
        batch = [row(i, i) for i in range(100)]
        pages = [dict(total_count=101, workflow_runs=rows)
                 for rows in (batch, [batch[-1], row(100, 100)])]
        with patch('stability.api', side_effect=pages) as get:
            self.assertEqual(len(s.runs(s.GUARD, at(0), at(120))), 101)
            self.assertIn('page=2', get.call_args.args[0])
