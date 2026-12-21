import tempfile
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
    from squat_capture.cloud.donations import Donations, DonationWorkers, TenantSupport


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
        with patch('squat_capture.cloud.donations.time.time',return_value=time.time() + 90000):
            emit('d')
        self.assertEqual(self.store.profile('11')['owed'], 48)

    def test_manager_reuses_and_stops_workers(self):
        manager=DonationWorkers(self.repo)
        with patch.object(TenantSupport,'start') as start,patch.object(TenantSupport,'close') as close:
            manager.tick();manager.tick();self.assertEqual(start.call_count,1)
            self.repo.save('11','streamlabs',{**self.config,'enabled':False})
            manager.tick();close.assert_called_once()
            self.assertEqual(manager.workers,{})

    def test_invalid_inputs(self):
        for values in ({'daily_limit':True},{'per_tip_limit':-1},{'unit':'NaN'},{'unit':'0'},{'squats':True},{'currency':'dollars'},{'enabled':'true'}):
            with self.assertRaises(ValueError):self.repo.save('11','streamlabs',{**self.config,**values})
        for amount in ('NaN','Infinity','-1','bad'):
            self.assertFalse(self.repo.receive('11','streamlabs',self.revision,'bad',amount,'USD'))
