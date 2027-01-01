"""Rollover invariants on isolated stores. The host calendar is irrelevant."""
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from dataclasses import replace
from datetime import timedelta, timezone
from pathlib import Path
from unittest.mock import Mock

from cryptography.fernet import Fernet
from squat_capture.cloud.reports.activity import activity_audit
from squat_capture.cloud import server
from squat_capture.cloud.overlay.studio.overlay_design import DEFAULT_THEME
from squat_capture.cloud.rewards.settlement.seasonal import ROLLOVER, Seasonal


class TimedStore(server.Store):
    @contextmanager
    def connection(self, **options):
        with super().connection(**options) as db:
            # Only replace the two-argument SQLite clock used by the trigger.
            db.create_function('strftime', 2, lambda fmt, when: str(int(self.now().timestamp())))
            yield db


class RolloverTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name)/'isolated.db'
        self.key = Fernet.generate_key()
        self.uid = '11'
        self.e = replace(ROLLOVER, user=self.uid, login='test_channel')
        self.at(-3)
        self.restart()
        self.store.login(dict(user_id=self.uid, login=self.e.login), {})
        self.store.login(dict(user_id='22', login='other'), {})
        self.token = self.store.rotate_overlay(self.uid)
        self.other = self.store.rotate_overlay('22')
        self.board = server.LeaderboardRepository(self.store.connection)

    def restart(self):
        self.store = TimedStore(self.path, self.key)
        self.store.now = lambda: self.now
        self.job = self.store.seasonal = Seasonal(self.store, self.e, self.store.now)
        self.reader = server.OverlayReader(self.store, Mock(current=lambda _: None), access=None)

    def at(self, seconds):
        self.now = self.e.midnight + timedelta(seconds=seconds)

    def arm(self, owed=1):
        self.store.set_owed(self.uid, owed)
        self.assertEqual('armed', self.job.check())
        self.assertEqual(owed, self.balance())

    def balance(self):
        return self.store.profile(self.uid)['owed']

    def history(self):
        return server.ActivityHistory(server.ActivityQueries(self.store.connection),None).page(
            self.uid, '', '', 'all', None)

    def test_binding_clock_and_disabled_default(self):
        self.assertEqual('124351362', ROLLOVER.user)
        self.assertEqual('2027-01-01T08:00:00+00:00', ROLLOVER.midnight.astimezone(timezone.utc).isoformat())
        self.assertFalse(server.Settings('https://example.test','x','x',self.key.decode(),str(self.path)).rollover_enabled)
        self.store.login(dict(user_id='22', login=ROLLOVER.login), {})
        self.assertEqual('unverified', Seasonal(self.store, clock=self.store.now).check())
        self.assertEqual('unverified', Seasonal(self.store, replace(self.e, login='other'), self.store.now).check())
        self.assertEqual('unverified', Seasonal(self.store, replace(self.e, user='22'), self.store.now).check())
        with self.store.connection() as db:
            self.assertFalse(db.execute('SELECT * FROM seasonal_events').fetchall())

    def test_zero_then_late_credit_no_replay(self):
        self.arm(0)
        self.at(0)
        self.store.set_owed(self.uid, 99)
        self.restart()
        self.assertEqual('skipped', self.job.check())
        self.store.set_owed(self.uid, 100)
        self.assertEqual('skipped', self.job.check())
        self.assertEqual(100, self.balance())
        self.assertIsNone(self.job.claim(self.token, 'a'*32))

    def test_one_and_concurrent_workers(self):
        self.arm()
        self.at(0)
        with ThreadPoolExecutor(8) as pool:
            self.assertEqual(['applied']*12, list(pool.map(lambda _: Seasonal(
                self.store,self.e,self.store.now).check(),range(12))))
        self.restart()
        self.assertEqual('applied', self.job.check())
        self.assertEqual(1001, self.balance())
        self.at(366*86400)
        self.assertEqual('applied', self.job.check())
        self.assertEqual(1001, self.balance())
        with self.store.connection() as db:
            self.assertEqual(1, db.execute('SELECT COUNT(*) FROM seasonal_events').fetchone()[0])
            self.assertTrue(activity_audit.balance(db,self.uid)['matches'])

    def test_history_privacy_rankings_and_independent_ledgers(self):
        server.Community(self.store,self.uid)
        with self.store.connection() as db:
            db.execute("INSERT OR REPLACE INTO community_channels(owner_id,total) VALUES('11',45)")
            db.execute('CREATE TABLE test_wallet(user_id TEXT, coins INTEGER, play_balance INTEGER)')
            db.execute("INSERT INTO test_wallet VALUES('22',11,27)")
        self.store.set_owed('22', 7)
        self.arm(1070)
        self.at(0)
        self.assertEqual('applied', self.job.check())
        self.assertEqual(2070, self.balance())
        self.assertEqual(7, self.store.profile('22')['owed'])
        with self.store.connection() as db:
            self.assertEqual((11,27),tuple(db.execute('SELECT coins,play_balance FROM test_wallet').fetchone()))
            self.assertEqual(45, db.execute('SELECT total FROM community_channels').fetchone()[0])
            self.assertEqual(0, db.execute('SELECT COUNT(*) FROM event_receipts').fetchone()[0])
        report = self.history()
        self.assertTrue(report['audit']['matches'])
        rows = [r for r in report['entries'] if r['source']==self.e.kind]
        self.assertEqual([1000], [r['amount'] for r in rows])
        self.assertEqual('Exerfries / System', rows[0]['viewer'])
        self.assertIsNone(rows[0]['viewer_ref'])
        link = self.board.share_link(self.uid,'create')['path'].split('/')[-1]
        def page(metric):
            return server.leaderboard(self.board,self.uid,metric,'all','',0,public=True,public_id=link)
        with self.assertRaises(PermissionError):
            page('activity')
        self.board.share_link(self.uid,'enable_activity')
        activity = page('activity')
        self.assertEqual(1,activity['total'])
        self.assertTrue(activity['entries'][0]['system'])
        self.assertNotIn('before',activity['entries'][0])
        self.assertEqual(0,activity['summary']['supporters'])
        self.assertEqual(0,activity['summary']['added'])
        self.assertEqual(1000,activity['summary']['net'])
        self.assertEqual([],page('added')['leaders'])
        self.assertEqual([],page('forgiven')['leaders'])

    def test_before_midnight_updates_and_late_recovery(self):
        self.arm(0)
        self.at(-1)
        self.store.set_owed(self.uid, 500)
        self.at(42)
        self.store.set_owed(self.uid, 490)
        self.restart()
        self.assertEqual('applied',self.job.check())
        self.assertEqual(1490,self.balance())

    def test_cleared_before_midnight(self):
        self.arm(1070)
        self.at(-1)
        self.store.set_owed(self.uid,0)
        self.at(0)
        self.assertEqual('skipped',self.job.check())
        self.assertEqual(0,self.balance())

    def test_no_checkpoint_no_guess(self):
        self.at(1)
        self.store.set_owed(self.uid,500)
        self.assertEqual('pending_review',self.job.check())
        self.restart()
        self.assertEqual('pending_review',self.job.check())
        self.assertEqual(500,self.balance())

    def test_lost_checkpoint_requires_review(self):
        self.arm()
        with self.store.connection() as db:
            db.execute('DROP TRIGGER seasonal_checkpoint')
        self.at(1)
        self.assertEqual('pending_review',self.job.check())
        self.assertEqual(1,self.balance())

    def test_other_channel_and_login_mismatch_at_deadline(self):
        self.arm()
        self.store.login(dict(user_id=self.uid,login='renamed'),{})
        self.at(0)
        self.assertEqual('unverified',self.job.check())
        self.assertEqual(1,self.balance())
        self.assertIsNone(self.job.claim(self.other,'a'*32))

    def test_expired_without_settlement(self):
        self.arm()
        self.at(86400)
        self.assertEqual('pending_review',self.job.check())
        self.assertEqual(1,self.balance())

    def test_transaction_failure_recovers(self):
        self.arm(500)
        with self.store.connection() as db:
            db.execute("""CREATE TRIGGER fail BEFORE UPDATE OF status ON seasonal_events
                          BEGIN SELECT RAISE(ABORT,'injected'); END""")
        self.at(0)
        with self.assertRaises(sqlite3.IntegrityError):
            self.job.check()
        self.assertEqual(500,self.balance())
        with self.store.connection() as db:
            self.assertTrue(activity_audit.balance(db,self.uid)['matches'])
            db.execute('DROP TRIGGER fail')
        self.restart()
        self.job.check()
        self.assertEqual(1500,self.balance())

    def test_two_sources_reconnect_refresh_and_failed_playback(self):
        self.arm()
        server.OverlayStudio(self.store.connection,self.store.overlays).save(
            self.uid,dict(DEFAULT_THEME,alertSounds=False,subVolume=35))
        def snap(instance):
            return self.reader.snapshot(self.token,instance*32)
        for client in 'ab':
            self.assertNotIn('seasonal',snap(client))
        self.at(0)
        self.job.check()
        self.assertNotIn('seasonal',self.reader.snapshot(self.other,'d'*32))
        first = snap('a')
        self.assertEqual(35, first['theme']['subVolume'])
        self.assertFalse(first['theme']['alertSounds'])
        self.assertEqual(first['seasonal'],snap('b')['seasonal'])
        self.assertTrue(first['seasonal']['src'].endswith('/Midnight.webm'))
        self.assertTrue(self.job.media_allowed(first['seasonal']['src']))
        self.assertFalse(self.job.media_allowed('/assets/seasonal/wrong/Midnight.webm'))
        self.assertNotIn('seasonal',snap('a'))
        self.restart()
        self.at(4)
        self.job.check()
        self.assertNotIn('seasonal',snap('c'))
        self.assertEqual(1001,self.balance())

    def test_offline_replay_once(self):
        self.arm()
        self.at(0)
        self.job.check()
        self.at(599)
        self.restart()
        with ThreadPoolExecutor(4) as pool:
            claims = list(pool.map(lambda x:self.job.claim(self.token,x*32),'abcd'))
        self.assertEqual(1,sum(map(bool,claims)))
        self.assertEqual(1001,self.balance())

    def test_replay_expired(self):
        self.arm()
        self.at(600)
        self.job.check()
        self.assertIsNone(self.job.claim(self.token,'a'*32))
        self.assertEqual(1001,self.balance())

    def test_concurrent_subscription_rep_and_timer(self):
        self.arm(10)
        self.store.save_rules(self.uid,dict(self.store.rules(self.uid),trigger_mode='both',sub_reps=5))
        reps = server.Challenges(self.store,clock=lambda:self.now.timestamp())
        run = reps.start(self.uid,'test',10)['id']
        lease = reps.claim(self.uid,run,'local')['lease']
        self.at(0)
        def sub():
            self.store.receive_event(self.uid,'channel.subscribe','sub',dict(
                broadcaster_user_id=self.uid,user_id='45',user_name='Viewer1',is_gift=False))
        with ThreadPoolExecutor(3) as pool:
            futures = [pool.submit(sub), pool.submit(reps.progress,self.uid,run,lease,1), pool.submit(self.job.check)]
            for result in futures:
                result.result()
        sub()
        self.assertEqual(1014,self.balance())
        self.assertEqual(1,self.store.profile(self.uid)['lifetime'])
        self.assertTrue(self.history()['audit']['balance']['matches'])
