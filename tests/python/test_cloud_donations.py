import json
import tempfile
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from threading import Event
import time
import unittest
from pathlib import Path
from unittest.mock import patch
try:
    from cryptography.fernet import Fernet
except ImportError:
    Fernet=None
if Fernet:
    from squat_capture.cloud.store import Store
    from squat_capture.cloud.integrations.donations.donations import Donations
    from squat_capture.cloud.integrations.donations.donation_workers import DonationWorkers, TenantSupport


@unittest.skipUnless(Fernet,'Install cloud requirements')
class DonationTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.store=Store(Path(self.tmp.name)/'db',Fernet.generate_key())
        for uid in ('11','22'):self.store.login({'user_id':uid,'login':'user'},{'access_token':'fake'})
        self.repo=Donations(self.store)
        self.config=dict(enabled=True,unit='2.50',squats=3,currency='USD',token='TEST-DONATION-TOKEN',channel='channel',clear_token=False)
        self.repo.save('11','streamlabs',self.config)
        self.revision,_=self.repo.read('11','streamlabs')

    def test_console_support_revision_tracks_new_receipts_even_at_zero_without_cross_account_updates(self):
        def revision(uid):
            return self.store.profile(uid, include_completion=True)['support_revision']
        before, other = revision('11'), revision('22')
        self.repo.receive('11','streamlabs',self.revision,'tiny','0.50','USD')
        after = revision('11')
        self.assertNotEqual(before, after)
        self.assertEqual(self.store.profile('11')['owed'],0)
        self.repo.receive('11','streamlabs',self.revision,'tiny','0.50','USD')
        self.store.set_owed('11',10)
        self.assertEqual(after,revision('11'))
        self.assertEqual(other,revision('22'))
        self.assertNotIn('support_revision',self.store.profile('11'))

    def test_encrypted_write_only_and_token_preserved(self):
        self.assertNotIn(b'TEST-DONATION-TOKEN',self.revision)
        self.assertNotIn('token',self.repo.public('11')['streamlabs'])
        self.repo.save('11','streamlabs',{**self.config,'token':''})
        self.assertEqual(self.repo.read('11','streamlabs')[1]['token'],'TEST-DONATION-TOKEN')
        self.repo.save('11','streamlabs',{**self.config,'enabled':False,'clear_token':True})
        self.assertFalse(self.repo.public('11')['streamlabs']['token_configured'])

    def test_decimal_units_duplicate_currency_and_tenant_isolation(self):
        self.assertTrue(self.repo.receive('11','streamlabs',self.revision,'one','7.49','USD'))
        self.assertFalse(self.repo.receive('11','streamlabs',self.revision,'one','7.49','USD'))
        self.assertFalse(self.repo.receive('11','streamlabs',self.revision,'two','5','EUR'))
        self.assertFalse(self.repo.receive('22','streamlabs',self.revision,'one','5','USD'))
        self.assertEqual(self.store.profile('11')['owed'],6)
        self.assertEqual(self.store.profile('22')['owed'],0)
        self.assertEqual(self.store.queue('11'),[])

    def test_stale_worker_rejected_after_disable(self):
        self.repo.save('11','streamlabs',{**self.config,'enabled':False})
        self.assertFalse(self.repo.receive('11','streamlabs',self.revision,'one','5','USD'))

    def test_saved_modes_only_change_future_events(self):
        self.store.set_owed('11', 20)
        self.store.save_rules('11', {**self.store.rules('11'), 'trigger_mode':'points', 'reward_id':'r', 'reward_reps':4})
        self.assertFalse(self.repo.receive('11','streamlabs',self.revision,'ignored','5','USD'))
        sub = {'broadcaster_user_id':'11','is_gift':False}
        reward = {'broadcaster_user_id':'11','reward':{'id':'r'}}
        self.store.receive_event('11','channel.subscribe','ignored-sub',sub)
        self.store.receive_event('11','channel.channel_points_custom_reward_redemption.add','a',{**reward,'id':'a'})
        self.assertEqual(self.store.profile('11')['owed'],24)
        self.store.save_rules('11', {**self.store.rules('11'), 'trigger_mode':'both', 'sub_reps':7, 'gift_reps':8, 'bits_reps':9})
        self.assertFalse(self.repo.receive('11','streamlabs',self.revision,'ignored','5','USD'))
        self.assertFalse(self.store.receive_event('11','channel.subscribe','ignored-sub',sub))
        self.assertTrue(self.repo.receive('11','streamlabs',self.revision,'new','5','USD'))
        self.store.receive_event('11','channel.subscribe','new-sub',sub)
        self.store.receive_event('11','channel.subscription.gift','gift',{'broadcaster_user_id':'11','total':2})
        self.store.receive_event('11','channel.cheer','bits',{'broadcaster_user_id':'11','bits':500})
        self.assertEqual(self.store.profile('11')['owed'],62)
        self.store.save_rules('11', {**self.store.rules('11'), 'trigger_mode':'paid'})
        self.store.receive_event('11','channel.channel_points_custom_reward_redemption.add','b',{**reward,'id':'b'})
        self.assertEqual(self.store.profile('11')['owed'],62)
        self.assertEqual(self.store.queue('11'), [])
        self.assertEqual(self.store.profile('22')['owed'],0)

    def test_overflow_rolls_back_receipt(self):
        self.store.set_owed('11',1000000000)
        with self.assertRaises(ValueError):self.repo.receive('11','streamlabs',self.revision,'one','5','USD')
        self.store.set_owed('11',0)
        self.assertTrue(self.repo.receive('11','streamlabs',self.revision,'one','5','USD'))

    def test_provider_adapter_ignores_test_donations(self):
        worker=TenantSupport(self.repo,'11','streamlabs',self.revision,self.repo.read('11','streamlabs')[1])
        worker.streamlabs({'type':'donation','isTest':True,'message':[{'id':'a','amount':'5','currency':'USD'}]})
        worker.streamlabs({'type':'donation','message':[{'id':'b','amount':'5','currency':'USD'}]})
        self.assertEqual(self.store.profile('11')['owed'],6)

    def test_streamlabs_large_tips_are_uncapped_by_default(self):
        defaults = self.repo.public('22')['streamlabs']
        self.assertEqual((defaults['per_tip_limit'], defaults['daily_limit']), (0, 0))
        self.repo.save('22', 'streamlabs', dict(self.config, unit=defaults['unit'], squats=defaults['squats']))
        worker = TenantSupport(self.repo, '22', 'streamlabs', *self.repo.read('22', 'streamlabs'))
        for event_id, expected in [('a', 1000), ('a', 1000), ('b', 2000)]:
            worker.streamlabs(dict(type='donation', message=[dict(id=event_id, amount='500.00', currency='USD')]))
            self.assertEqual(self.store.profile('22')['owed'], expected)

    def test_removing_saved_limits_only_changes_future_tips(self):
        config = dict(self.config, unit='1', squats=2)
        self.repo.save('11', 'streamlabs', dict(config, per_tip_limit=100, daily_limit=150))
        self.repo.save('11', 'streamlabs', config)
        previous, _ = self.repo.read('11', 'streamlabs')
        self.assertTrue(self.repo.receive('11', 'streamlabs', previous, 'first', '500', 'USD'))
        self.assertEqual(self.store.profile('11')['owed'], 100)
        self.repo.save('11', 'streamlabs', dict(config, per_tip_limit=0, daily_limit=0))
        current, _ = self.repo.read('11', 'streamlabs')
        self.assertFalse(self.repo.receive('11', 'streamlabs', current, 'first', '500', 'USD'))
        self.assertTrue(self.repo.receive('11', 'streamlabs', current, 'next', '500', 'USD'))
        self.assertEqual(self.store.profile('11')['owed'], 1100)

    def test_streamlabs_caps_dedup_and_audit(self):
        self.store.save_rules('11', dict(self.store.rules('11'), trigger_mode='both',
            bonuses=[dict(kind='streamlabs', unit='10', reps=5, enabled=True)]))
        self.repo.save('11', 'streamlabs', dict(self.config, unit='1', squats=2, per_tip_limit=23, daily_limit=25))
        worker = TenantSupport(self.repo, '11', 'streamlabs', *self.repo.read('11', 'streamlabs'))
        def emit(event_id, **kwargs):
            item = dict(id=event_id, amount='10.75', currency='USD', name='Tipper')
            worker.streamlabs(dict(type='donation', message=[{**item, **kwargs}]))
        emit('test', is_test=True)
        emit('eur', currency='EUR')
        emit(' ')
        emit('a')
        emit('a')
        self.assertEqual(self.store.profile('11')['owed'], 23)
        emit('b', is_anonymous=True)
        emit('c')
        self.assertEqual(self.store.profile('11')['owed'], 25)
        with self.store.connection() as db:
            rows = db.execute("""SELECT amount, json_extract(facts,'$.base'), json_extract(facts,'$.bonus'), viewer
                FROM event_receipts JOIN activity_ledger USING(user_id,event_key)
                JOIN event_activity USING(user_id,event_key) WHERE user_id='11' ORDER BY seq""").fetchall()
            self.assertEqual([tuple(row) for row in rows], [(23,20,3,'Tipper'),(2,2,0,'Anonymous'),(0,0,0,'Tipper')])
        with patch('squat_capture.cloud.integrations.donations.donations.time.time',return_value=time.time() + 90000):
            emit('d')
        self.assertEqual(self.store.profile('11')['owed'], 48)

    def test_concurrent_tips_split_the_daily_allowance_once(self):
        self.store.save_rules('11', dict(self.store.rules('11'), trigger_mode='both',
            bonuses=[dict(kind='streamlabs', unit='0.3', reps=3, enabled=True)]))
        self.repo.save('11', 'streamlabs', dict(self.config, unit='0.1', squats=2,
                                                per_tip_limit=8, daily_limit=9))
        revision, _ = self.repo.read('11', 'streamlabs')

        def receive(event):
            return self.repo.receive('11', 'streamlabs', revision, event, '0.30', 'USD')

        with ThreadPoolExecutor(max_workers=4) as pool:
            self.assertEqual(sum(pool.map(receive, ['a', 'a', 'b', 'c'])), 3)
        with self.store.connection() as db:
            rows = db.execute('SELECT amount, facts, owed_after-owed_before AS delta FROM event_receipts '
                              'JOIN activity_ledger USING(user_id,event_key) ORDER BY seq').fetchall()
        self.assertEqual([row['amount'] for row in rows], [8, 1, 0])
        for row, split in zip(rows, [(6, 2), (1, 0), (0, 0)]):
            facts = json.loads(row['facts'])
            self.assertEqual((facts['base'], facts['bonus']), split)
            self.assertEqual(facts['uncapped'], 9)
            self.assertEqual(sum(split), row['delta'])
            self.assertNotIn(self.config['token'], row['facts'])
        self.assertEqual(self.store.profile('11')['owed'], 9)

    def test_manager_reuses_and_stops_workers(self):
        manager=DonationWorkers(self.repo)
        with patch.object(TenantSupport,'start') as start,patch.object(TenantSupport,'close') as close:
            manager.tick();manager.tick();self.assertEqual(start.call_count,1)
            self.repo.save('11','streamlabs',{**self.config,'enabled':False})
            manager.tick();close.assert_called_once()
            self.assertEqual(manager.workers,{})

    def test_worker_failure_is_isolated_redacted_and_retried(self):
        self.repo.save('22', 'streamlabs', self.config)
        manager = DonationWorkers(self.repo)
        self.addCleanup(manager.stop)
        original = self.repo.decode_config

        def decode(revision):
            if revision == self.revision:
                raise RuntimeError(self.config['token'])
            return original(revision)

        with patch.object(TenantSupport, 'start') as start:
            with patch.object(self.repo, 'decode_config', side_effect=decode), self.assertLogs(level='WARNING') as log:
                manager.tick()
                manager.tick()
            self.assertEqual(len(log.output), 1)
            self.assertNotIn(self.config['token'], str(log.output))
            self.assertTrue(manager.status('11')['streamlabs'].startswith('Disconnected'))
            self.assertIn(('22', 'streamlabs'), manager.workers)
            manager.tick()
            self.assertEqual(start.call_count, 2)
            self.assertFalse(manager.failed)
            self.assertIn(('11', 'streamlabs'), manager.workers)
            with self.store.connection() as db:
                db.execute("UPDATE users SET has_credentials=0 WHERE id='11'")
            self.assertFalse(self.repo.receive('11', 'streamlabs', self.revision, 'stale', '5', 'USD'))
            manager.tick()
            self.assertNotIn(('11', 'streamlabs'), manager.workers)
            self.assertIn(('22', 'streamlabs'), manager.workers)

    def test_refresh_batches_reads_and_decodes_only_changed_revisions(self):
        self.repo.save('22', 'streamlabs', dict(self.config, enabled=False))
        manager = DonationWorkers(self.repo)
        self.addCleanup(manager.stop)
        connection = self.store.connection
        selects = []

        @contextmanager
        def measured():
            with connection() as db:
                db.set_trace_callback(lambda sql: selects.append(1) if sql.startswith('SELECT') else None)
                yield db

        with patch.object(TenantSupport, 'start') as start, patch.object(TenantSupport, 'close') as close, \
                patch.object(self.repo, 'decode_config', wraps=self.repo.decode_config) as decode:
            with patch.object(self.store, 'connection', measured):
                manager.tick()
                self.assertEqual(decode.call_count, 2)
                decode.reset_mock()
                manager.tick()
                self.assertEqual(len(selects), 2)
                decode.assert_not_called()
            self.repo.save('11', 'streamlabs', dict(self.config, token='replacement'))
            decode.reset_mock()
            manager.tick()
            decode.assert_called_once()
            close.assert_called_once()
            self.assertEqual(start.call_count, 2)
            self.assertFalse(self.repo.receive('11', 'streamlabs', self.revision, 'old', '5', 'USD'))

    def test_status_does_not_wait_for_snapshot_and_failed_reads_preserve_workers(self):
        manager = DonationWorkers(self.repo)
        self.addCleanup(manager.stop)
        with patch.object(TenantSupport, 'start'):
            manager.tick()
        active = manager.workers[('11', 'streamlabs')]
        entered, release = Event(), Event()

        def delayed():
            entered.set()
            release.wait(5)
            raise RuntimeError('offline')

        with patch.object(self.repo, 'worker_revisions', side_effect=delayed), ThreadPoolExecutor(2) as pool:
            refresh = pool.submit(manager.tick)
            try:
                self.assertTrue(entered.wait(2))
                self.assertIn('streamlabs', pool.submit(manager.status, '11').result(timeout=2))
            finally:
                release.set()
            with self.assertRaises(RuntimeError):
                refresh.result()
        self.assertIs(manager.workers[('11', 'streamlabs')], active)

    def test_failed_worker_start_is_not_cached(self):
        manager = DonationWorkers(self.repo)
        self.addCleanup(manager.stop)
        with patch.object(TenantSupport, 'start', side_effect=[RuntimeError(), None]) as start:
            with self.assertLogs(level='WARNING'):
                manager.tick()
            self.assertNotIn(('11', 'streamlabs'), manager.workers)
            manager.tick()
            self.assertEqual(start.call_count, 2)
            self.assertIn(('11', 'streamlabs'), manager.workers)

    def test_invalid_inputs(self):
        for values in ({'daily_limit':True},{'per_tip_limit':-1},{'unit':'NaN'},{'unit':'0'},{'squats':True},{'currency':'dollars'},{'enabled':'true'}):
            with self.assertRaises(ValueError):self.repo.save('11','streamlabs',{**self.config,**values})
        for amount in ('NaN','Infinity','-1','bad'):
            self.assertFalse(self.repo.receive('11','streamlabs',self.revision,'bad',amount,'USD'))
