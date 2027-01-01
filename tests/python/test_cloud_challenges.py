"""Real SQLite transactions; fake camera clients and time, no external calls."""
import tempfile
import unittest
from sqlite3 import IntegrityError
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

try:
    from cryptography.fernet import Fernet
except ImportError:
    Fernet = None
if Fernet:
    from squat_capture.cloud.store import Store
    from squat_capture.cloud.live.challenges.challenges import Challenges, ChallengeConflict, DailyLimitReached


@unittest.skipUnless(Fernet,'Install requirements-cloud.txt')
class ChallengeTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.key = Fernet.generate_key()
        self.store = Store(Path(self.tmp.name)/'db.sqlite3',self.key)
        for uid in ('11','22'):
            self.store.login({'user_id':uid,'login':'test'+uid},{'access_token':'fake'})
            self.store.save_rules(uid,{**self.store.rules(uid),'reward_id':'reward','reward_reps':3,'sub_reps':5})
        # Existing future debt is independent of the two queued redemptions.
        self.store.set_owed('11',6)
        for event_id in ('one','two'):
            self.store.receive_event('11','channel.channel_points_custom_reward_redemption.add',event_id,
                {'id':event_id,'broadcaster_user_id':'11','reward':{'id':'reward'},'user_name':event_id})
        self.now = 1000
        self.service = Challenges(self.store,clock=lambda:self.now)
        self.run = self.service.start('11','start-one')['id']
        self.lease = self.service.claim('11',self.run,'camera-a')['lease']

    def progress(self, count):
        return self.service.progress('11',self.run,self.lease,count)

    def test_camera_begin_checks_queue_and_does_not_replace_a_changed_set(self):
        self.progress(3)
        seq = self.store.queue('11')[0]['seq']
        with self.assertRaises(ChallengeConflict):
            self.service.begin_capture('11', 'queue', 'cam', None, None, False, seq + 1)
        self.assertIsNone(self.service.state('11'))
        run = self.service.begin_capture('11', 'queue', 'cam', None, None, False, seq)['run']
        self.assertEqual(run['seq'], seq)
        self.service.pause('11', run['id'])
        with self.assertRaises(ChallengeConflict):
            self.service.begin_capture('11', 'resume-old', 'cam', self.run, None, False, None)
        self.assertEqual(self.service.state('11')['status'], 'paused')
        self.service.daily.save('11', 3, 'UTC')
        with self.assertRaises(DailyLimitReached):
            self.service.begin_capture('11', 'resume', 'cam', run['id'], None, False, None)
        self.assertEqual(self.service.state('11')['status'], 'paused')

    def test_resize_free_set_preserves_progress_and_active_camera_lease(self):
        run = self.service.start('22', 'free-set', 10)
        lease = self.service.claim('22', run['id'], 'camera')['lease']
        self.service.progress('22', run['id'], lease, 2)

        updated = self.service.set_target('22', run['id'], 4)
        self.assertEqual((updated['done'], updated['target'], updated['status']), (2, 4, 'active'))
        self.assertTrue(updated['camera_connected'])
        with self.assertRaises(ChallengeConflict):
            self.service.set_target('22', run['id'], 2)
        with self.assertRaises(ChallengeConflict):
            self.service.set_target('22', self.run, 4)
        self.assertEqual(self.service.set_target('11', self.run, 4)['target'], 4)
        completed = self.service.progress('22', run['id'], lease, 4)['run']
        self.assertEqual((completed['done'], completed['status']), (4, 'completed'))
        self.assertEqual(self.store.profile('22')['lifetime'], 4)

    def test_daily_cap_uses_streamer_midnight_and_leaves_orders_unlimited(self):
        zone = ZoneInfo('America/Los_Angeles')
        self.now = datetime(2026,12,10,23,59,54,tzinfo=zone).timestamp()
        self.lease = self.service.claim('11',self.run,'camera-a')['lease']
        self.service.daily.save('11',2,'America/Los_Angeles')
        result = self.progress(3)
        self.assertEqual(result['accepted'],2)
        self.assertTrue(result['daily_limit_reached'])
        self.assertEqual(self.progress(2)['accepted'],2)
        with self.assertRaises(DailyLimitReached):
            self.service.claim('11',self.run,'camera-a')
        self.store.receive_event('11','channel.subscribe','extra',{'broadcaster_user_id':'11','is_gift':False})
        self.assertEqual(self.store.profile('11')['owed'],9)
        self.assertEqual(self.service.daily.state('11')['completed'],2)
        self.assertEqual(self.service.daily.state('22')['completed'],0)
        self.now += 6
        self.assertEqual(self.service.daily.state('11')['completed'],0)
        self.assertEqual(self.store.profile('11')['owed'],9)
        self.lease = self.service.claim('11',self.run,'camera-a')['lease']
        self.assertEqual(self.progress(3)['accepted'],3)
        self.assertEqual(self.service.daily.state('11')['completed'],1)
        self.assertEqual(self.store.profile('11')['owed'],8)

    def test_limit_changes_keep_existing_reps_and_validate_input(self):
        self.progress(2)
        for limit, timezone in [(-1,'UTC'), (True,'UTC'), (50,'Invalid/Zone')]:
            with self.assertRaises(ValueError):
                self.service.daily.save('11',limit,timezone)
        self.assertEqual(self.service.daily.save('11',1,'UTC')['remaining'],0)
        self.assertEqual(self.progress(3)['accepted'],2)
        self.assertEqual(self.service.daily.save('11',0,'UTC')['completed'],2)
        self.lease = self.service.claim('11',self.run,'camera-a')['lease']
        self.assertEqual(self.progress(3)['accepted'],3)

    def test_cumulative_progress_duplicates_and_reordering(self):
        self.assertEqual(self.store.profile('11')['owed'],6)
        self.assertEqual(self.progress(2)['accepted'],2)
        self.assertEqual(self.progress(2)['accepted'],2)
        self.assertEqual(self.progress(1)['accepted'],2)
        self.assertEqual(self.store.profile('11')['owed'],4)
        self.assertEqual(self.store.profile('11')['lifetime'],2)
        self.assertEqual(self.store.queue('11')[0]['done'],2)
        self.assertEqual(self.store.profile('22')['lifetime'],0)

    def test_completion_waits_for_manual_next_and_start_retry_is_safe(self):
        self.assertEqual(self.progress(3)['run']['status'],'completed')
        self.assertIsNone(self.service.state('11'))
        self.assertEqual(self.service.start('11','start-one')['id'],self.run)
        self.assertIsNone(self.service.state('11'))
        next_run = self.service.start('11','start-two')
        self.assertNotEqual(next_run['id'],self.run)
        self.assertEqual(next_run['viewer'],'two')
        self.assertEqual(self.progress(3)['accepted'],3)
        self.assertEqual(self.store.profile('11')['lifetime'],3)
        self.assertEqual(self.store.profile('11')['owed'],3)

    def test_toggle_auto_continue_without_changing_progress(self):
        run = self.service.start('22', 'toggle-start', 10)['id']
        toggle = self.service.set_auto_continue
        with self.assertRaises(ChallengeConflict):
            toggle('22', run, True)
        self.service.daily.save('22', 23, 'UTC')
        with self.assertRaises(ChallengeConflict):
            toggle('22', self.run, True)
        with self.assertRaises(ChallengeConflict):
            toggle('11', self.run, False)
        with self.assertRaises(ValueError):
            toggle('22', run, 'false')
        lease = self.service.claim('22', run, 'camera')['lease']
        self.service.progress('22', run, lease, 1)
        self.service.pause('22', run)
        paused = self.service.state('22')
        self.assertEqual(toggle('22', run, True), {**paused, 'auto_target': 10})
        self.service.start('22', 'toggle-resume', 10)
        lease = self.service.claim('22', run, 'camera')['lease']
        nxt = self.service.progress('22', run, lease, 10)['next_run']
        with self.assertRaises(ChallengeConflict):
            toggle('22', run, False)
        self.assertNotIn('auto_target', toggle('22', nxt['id'], False))
        self.assertNotIn('next_run', self.service.progress('22', nxt['id'], lease, 10))
        self.assertEqual(self.service.daily.state('22')['completed'], 20)

    def test_auto_sets_transfer_camera_and_stop_at_daily_limit(self):
        self.service.daily.save('22', 23, 'UTC')
        run = self.service.start('22', 'auto-sets', 10, auto_continue=True)
        self.assertEqual(run['target'], 10)
        lease = self.service.claim('22', run['id'], 'camera')['lease']
        first = self.service.progress('22', run['id'], lease, 10)
        self.assertEqual(first['run']['status'], 'completed')
        next_run = first['next_run']
        profile = self.store.profile('22', include_completion=True)
        self.assertEqual(profile['last_completed_set'], first['run']['seq'])
        self.assertEqual(profile['lifetime'], 10)
        self.assertIsNone(self.store.profile('11', include_completion=True)['last_completed_set'])
        self.assertEqual((next_run['done'], next_run['target']), (0, 10))
        self.assertEqual(self.service.progress('22', run['id'], lease, 10), first)
        with self.assertRaises(ChallengeConflict):
            self.service.claim('22', next_run['id'], 'another-camera')
        last = self.service.progress('22', next_run['id'], lease, 10)['next_run']
        self.assertEqual(last['target'], 3)
        final = self.service.progress('22', last['id'], lease, 3)
        self.assertTrue(final['daily_limit_reached'])
        self.assertNotIn('next_run', final)
        self.assertIsNone(self.service.state('22'))
        self.assertEqual(self.service.daily.state('22')['completed'], 23)

    def test_challenge_continues_after_debt_is_paid(self):
        self.store.set_owed('11',1)
        self.store.observe_stream('11',{'id':'stream-a','user_id':'11','started_at':'2026-10-17T10:00:00Z'})
        self.assertEqual(self.progress(2)['run']['status'],'active')
        self.assertEqual(self.store.profile('11')['owed'],0)
        self.assertEqual(self.progress(3)['run']['status'],'completed')
        self.assertEqual(self.store.profile('11')['owed'],0)
        self.assertEqual(self.store.profile('11')['lifetime'],3)
        self.assertEqual(self.store.stream_summary('11')['completed'],3)
        self.assertEqual(len(self.store.queue('11')),1)

    def test_pause_resume_invalidates_old_lease(self):
        self.progress(1)
        self.service.pause('11',self.run)
        self.assertEqual(self.progress(1)['accepted'],1)
        with self.assertRaises(ChallengeConflict): self.progress(2)
        self.assertEqual(self.service.start('11','resume')['id'],self.run)
        with self.assertRaises(ChallengeConflict): self.progress(2)
        self.lease = self.service.claim('11',self.run,'camera-a')['lease']
        self.assertEqual(self.progress(2)['accepted'],2)

    def test_lease_exclusive_and_expiry_fences_old_camera(self):
        with self.assertRaises(ChallengeConflict): self.service.claim('11',self.run,'camera-b')
        self.assertEqual(self.service.claim('11',self.run,'camera-a')['lease'],self.lease)
        self.now += 16
        with self.assertRaises(ChallengeConflict): self.progress(1)
        fresh = self.service.claim('11',self.run,'camera-b')
        self.assertNotEqual(fresh['lease'],self.lease)
        with self.assertRaises(ChallengeConflict): self.progress(1)
        self.service.progress('11',self.run,fresh['lease'],1)

    def test_foreign_account_cannot_claim_pause_or_count(self):
        for call in (lambda:self.service.claim('22',self.run,'camera-a'),
                     lambda:self.service.pause('22',self.run),
                     lambda:self.service.progress('22',self.run,self.lease,1),
                     lambda:self.service.start('22','start-one')):
            with self.assertRaises(ChallengeConflict): call()
        self.assertEqual(self.store.profile('11')['lifetime'],0)

    def test_restart_preserves_accepted_counts(self):
        self.progress(2)
        restored = Challenges(Store(self.store.path,self.key),clock=lambda:self.now)
        self.assertEqual(restored.progress('11',self.run,self.lease,2)['accepted'],2)
        self.assertEqual(restored.state('11')['done'],2)
        self.assertEqual(self.store.profile('11')['lifetime'],2)

    def test_concurrent_duplicate_commits_once(self):
        self.store.observe_stream('11',{'id':'stream-a','user_id':'11','started_at':'2026-10-17T10:00:00Z'})
        with ThreadPoolExecutor(max_workers=6) as pool:
            replies = list(pool.map(lambda _:self.progress(2),range(12)))
        self.assertTrue(all(r['accepted']==2 for r in replies))
        self.assertEqual(self.store.profile('11')['lifetime'],2)
        self.assertEqual(self.service.daily.state('11')['completed'],2)
        self.assertEqual(self.store.stream_summary('11')['completed'],2)

    def test_concurrent_start_does_not_take_two_challenges(self):
        with ThreadPoolExecutor(max_workers=6) as pool:
            runs = list(pool.map(lambda n:self.service.start('11',str(n)),range(12)))
        self.assertEqual({r['id'] for r in runs},{self.run})

    def test_invalid_counts_never_change_totals(self):
        for count in (True,-1,1.5,'1',4,100001):
            with self.assertRaises(ValueError): self.progress(count)
        self.assertEqual(self.store.profile('11')['lifetime'],0)

    def test_owed_never_negative_and_support_never_queues(self):
        self.store.set_owed('11',0)
        self.progress(1)
        self.assertEqual(self.store.profile('11')['owed'],0)
        self.store.receive_event('11','channel.subscribe','sub',{'broadcaster_user_id':'11','is_gift':False})
        self.progress(2)
        self.assertEqual(self.store.profile('11')['owed'],4)
        self.assertEqual(len(self.store.queue('11')),2)

    def test_counter_limit_rolls_back_everything(self):
        self.service.daily.save('11',1,'UTC')
        self.store.observe_stream('11',{'id':'stream-a','user_id':'11','started_at':'2026-10-17T10:00:00Z'})
        with self.store.connection() as db:
            db.execute('UPDATE users SET lifetime=1000000000 WHERE id=?',('11',))
        with self.assertRaises(ChallengeConflict): self.progress(2)
        self.assertEqual(self.service.state('11')['accepted'],0)
        self.assertTrue(self.service.state('11')['camera_connected'])
        self.assertEqual(self.store.profile('11')['owed'],6)
        self.assertEqual(self.store.queue('11')[0]['done'],0)
        self.assertEqual(self.service.daily.state('11')['completed'],0)
        self.assertEqual(self.store.stream_summary('11')['completed'],0)

    def test_public_overlay_contains_no_run_or_lease(self):
        link = self.store.rotate_overlay('11')
        self.progress(1)
        self.assertEqual(self.store.overlay(link),{'owed':5,'lifetime':1})
        self.assertNotIn('lease',self.service.state('11'))
        self.assertNotIn('page_id',self.service.state('11'))

    def test_daily_log_failure_rolls_back_stream_totals_and_allows_retry(self):
        self.store.observe_stream('11', {'id':'stream-a','user_id':'11','started_at':'2026-10-17T10:00:00Z'})
        with self.store.connection() as db:
            db.execute("""CREATE TRIGGER fail_rep_log BEFORE INSERT ON broadcaster_rep_log
                          BEGIN SELECT RAISE(ABORT, 'rep log unavailable'); END""")
        with self.assertRaises(IntegrityError):
            self.progress(2)
        self.assertEqual(self.service.state('11')['accepted'], 0)
        self.assertEqual(self.store.profile('11')['owed'], 6)
        self.assertEqual(self.store.profile('11')['lifetime'], 0)
        self.assertEqual(self.store.stream_summary('11')['completed'], 0)
        with self.store.connection() as db:
            db.execute('DROP TRIGGER fail_rep_log')
        self.assertEqual(self.progress(2)['accepted'], 2)
        self.assertEqual(self.service.daily.state('11')['completed'], 2)
        self.assertEqual(self.store.stream_summary('11')['completed'], 2)
