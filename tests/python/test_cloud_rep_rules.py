"""Unit tests for capture policies with no storage or HTTP dependencies."""
import unittest
from datetime import datetime, timezone

from squat_capture.cloud.live.challenges.rep_rules import (
    ChallengeConflict, RepProgress, completion_totals, daily_budget, local_day_bounds,
    pending_reps, plan_progress, validate_set_capacity,
)


class RepRulesTests(unittest.TestCase):
    def test_retries_acknowledge_previous_count_even_without_a_live_lease(self):
        run = dict(accepted=2, status='paused', lease_until=0, current_lease='', lease='old', now=100)
        self.assertEqual(pending_reps(1, **run), 0)
        self.assertEqual(pending_reps(2, **run), 0)
        with self.assertRaises(ChallengeConflict):
            pending_reps(3, **run)

    def test_daily_budget_clips_the_batch_and_releases_the_lease_only_on_overflow(self):
        state = dict(accepted=1, done=1, target=4)
        self.assertEqual(plan_progress(3, **state, daily_remaining=2), RepProgress(3, 2, 'active', True, True))
        self.assertEqual(plan_progress(3, **state, daily_remaining=3), RepProgress(4, 3, 'completed', False, True))
        self.assertEqual(plan_progress(3, **state, daily_remaining=0), RepProgress(1, 0, 'active', True, True))
        self.assertEqual(plan_progress(3, **state, daily_remaining=None), RepProgress(4, 3, 'completed', False, False))
        with self.assertRaises(ValueError):
            validate_set_capacity(4, done=1, target=4)

    def test_completion_can_continue_after_debt_hits_zero(self):
        self.assertEqual(completion_totals(1, 10, 3), (0, 13))
        self.assertEqual(completion_totals(0, 999_999_999, 1), (0, 1_000_000_000))
        with self.assertRaises(ChallengeConflict):
            completion_totals(0, 1_000_000_000, 1)

    def test_daily_budget_uses_local_midnights_even_when_the_day_is_shorter(self):
        noon_utc = datetime(2026, 3, 8, 12, tzinfo=timezone.utc).timestamp()
        start, end = local_day_bounds(noon_utc, 'America/Los_Angeles')
        self.assertEqual(end - start, 23 * 3600)
        self.assertEqual(local_day_bounds(end, 'America/Los_Angeles')[0], end)
        self.assertEqual(daily_budget(2, 'America/Los_Angeles', 3)['remaining'], 0)
        self.assertIsNone(daily_budget(0, None, 3)['remaining'])
