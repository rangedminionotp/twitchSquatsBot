"""HTTP tests with two throwaway channels. Never contact Twitch or Stripe."""
from datetime import datetime, timezone
import json
from io import BytesIO
from queue import Queue
from zipfile import ZipFile
import unittest
from uuid import uuid4
from unittest.mock import patch

if __package__:
    from . import test_cloud
else:
    import test_cloud

@unittest.skipUnless(test_cloud.Fernet, 'Install cloud requirements')
class StudioTests(unittest.TestCase):
    setUp = test_cloud.CloudTests.setUp
    close_server = test_cloud.CloudTests.close_server
    call = test_cloud.CloudTests.call
    production = test_cloud.CloudTests.production
    twitch_callback = test_cloud.CloudTests.twitch_callback

    def test_production_settings_two_logins_simulated_counter_two_browser_sources(self):
        self.production()
        self.a, self.b = self.twitch_callback('11'), self.twitch_callback('22')
        self.store.set_owed('11',631)
        self.store.set_owed('22',412)
        links = ['/api/overlay/'+self.store.rotate_overlay(uid) for uid in ('11','22')]
        def totals():
            return [json.loads(self.call(path)[1])['owed'] for path in links]
        self.assertEqual(totals(),[631,412])
        self.pair(expected_login='user11')
        ticket = self.sync()['ticket']
        self.sync(ticket)
        self.sync(ticket)
        self.assertEqual(totals(),[630,412])
        query = dict(month='', viewer='', filter_by='sets', before=None)
        row, = self.post('studio/activity',query)['entries']
        self.assertEqual((row['source'],row['number'],row['reps']),('sets',1,1))
        self.assertEqual(self.post('studio/activity',query,account=self.b)['entries'],[])
        self.assertEqual([json.loads(self.call('/api/me',token=t)[1])['user']['owed']
                          for t in (self.a,self.b)],totals())
        self.post('desktop/config',{'enabled':False,'target':2})
        self.assertFalse(json.loads(self.call('/api/me',token=self.a)[1])['challenge']['camera_connected'])
        self.assertNotIn('ticket',self.sync())
        self.assertEqual(totals(),[630,412])

    def test_counter_download_has_explicit_file_list_and_no_secrets(self):
        path = '/downloads/Exerfries-Windows.zip'
        self.assertEqual(self.call(path)[0],403)
        status,raw,_ = self.call(path,token=self.a)
        self.assertEqual(status,200)
        with ZipFile(BytesIO(raw)) as archive:
            from scripts.install_counter import EXPECTED
            self.assertEqual(len(bytes.fromhex(EXPECTED)),32)
            self.assertEqual(len(archive.namelist()),11)
            self.assertIn('Exerfries/scripts/streamlabs_counter/sync.py',archive.namelist())
            self.assertTrue(all(x.endswith(('.py','.pyw','.txt','.md')) for x in archive.namelist()))

    def test_companion_retry_lost_ack_and_release_after_streamlabs_exit(self):
        import asyncio
        from scripts.streamlabs_counter.sync import Sync
        self.pair()
        self.store.set_owed('11',631)
        responses = Queue()
        sent = []

        def send(path, token, body):
            result = self.desktop(path,token,body)
            if body.get('ticket'):
                sent.append(body['ticket'])
                if len(sent)==1:
                    raise TimeoutError()
            return result

        with patch('scripts.streamlabs_counter.sync.send',side_effect=send):
            client = Sync(self.token,responses.put)
            try:
                self.assertTrue(asyncio.run(client.permission()))
                self.assertTrue(client.allowed())
                self.assertEqual(responses.get(timeout=3), 'Ready to open camera')
                for name, status in [('on','Live sync'),('rep','Live sync'),('off','Camera off'),
                                     ('rep',None),('on','Live sync'),('rep','Live sync')]:
                    client.event(name)
                    if status:
                        self.assertEqual(responses.get(timeout=3),status)
                    if name=='off':
                        me=json.loads(self.call('/api/me',token=self.a)[1])
                        self.assertFalse(me['desktop']['online'])
                        self.assertFalse(me['challenge']['camera_connected'])
            finally:
                client.event('stop')
                client.thread.join(timeout=3)
        self.assertFalse(client.thread.is_alive())
        self.assertEqual(len(sent),3)
        self.assertEqual(sent[0],sent[1])
        self.assertNotEqual(sent[1],sent[2])
        self.assertEqual(self.store.profile('11')['owed'],629)

    def test_paused_and_revoked_devices_cannot_post_stale_reps(self):
        self.pair()
        ticket = self.sync()['ticket']
        self.post('desktop/config',{'enabled':False,'target':2})
        self.assertEqual(self.sync(ticket)['status'],'Sync off')
        self.post('desktop/config',{'enabled':True,'target':2})
        self.assertNotIn('ticket',self.sync(ticket))
        first = self.sync()['ticket']
        self.sync(first)
        run = json.loads(self.call('/api/me',token=self.a)[1])['challenge']
        self.post('challenge/pause',{'run_id':run['id']})
        self.assertNotIn('ticket',self.sync())
        self.post('capture/end',{'run_id':run['id']})
        self.assertNotIn('ticket',self.sync())
        self.assertEqual(self.store.profile('11')['lifetime'],1)

    def post(self, path, payload, status=200, *, account=None):
        actual, body, _ = self.call('/api/'+path, 'POST', account or self.a, payload)
        self.assertEqual(actual, status, body)
        return json.loads(body)

    def desktop(self, path, bearer, payload, status=200):
        actual, body, _ = self.call('/desktop/'+path,'POST',body=payload,headers={'Authorization':'Bearer '+bearer})
        self.assertEqual(actual,status,body)
        return json.loads(body)

    def pair(self,expected_login='alice'):
        code = self.post('desktop/code',{})['code']
        device = self.desktop('pair',code,{})
        self.desktop('pair',code,{},401)
        self.assertEqual(device['login'],expected_login)
        self.token = device['token']
        self.post('desktop/config',{'enabled':True,'target':2},409)
        self.post('daily-reps',{'limit':3,'timezone':'UTC'})
        self.post('desktop/config',{'enabled':True,'target':2})
        self.assertNotIn('ticket',self.sync())
        self.store.observe_stream('11',{'user_id':'11','id':'123','started_at':datetime.now(timezone.utc).isoformat()})

    def sync(self,ticket=None, status=200):
        return self.desktop('sync',self.token,{'ticket':ticket},status)

    def test_read_only_camera_preflight_and_stream_recap(self):
        self.store.set_owed('11', 10)
        self.pair()
        self.desktop('status', 'unknown', {}, 401)
        self.assertTrue(self.desktop('status', self.token, {})['allowed'])
        self.assertFalse(self.store.broadcaster_overlay('11')['challenge'])
        self.assertIsNone(self.post('studio/recap', {'stream_id':None})['report'])
        self.sync(self.sync()['ticket'])
        self.store.receive_event('11','channel.subscribe','first',{
            'broadcaster_user_id':'11','user_id':'33','user_name':'AliceFan','is_gift':False})
        self.store.save_rules('11', dict(self.store.rules('11'), fries_reward_id='fries',fries_enabled=True))
        self.store.receive_event('11','channel.channel_points_custom_reward_redemption.add','feed',{
            'broadcaster_user_id':'11','user_id':'44','user_name':'Jade','id':'redemption',
            'reward':{'id':'fries','title':'Feed the cat'}})
        self.store.set_owed('11', 12)
        self.store.observe_stream('11', None)
        self.assertFalse(self.desktop('status', self.token, {})['allowed'])
        recap = self.post('studio/recap', {'stream_id':None})
        report = recap['report']
        self.assertEqual((report['completed'],report['added'],report['forgiven']), (1,5,1))
        self.assertEqual((report['before'],report['after'],report['adjustment']), (10,12,-1))
        self.assertEqual(report['challenger']['viewer'], 'AliceFan')
        self.assertEqual(report['feeder']['viewer'], 'Jade')
        self.store.set_owed('11', 99)
        self.store.observe_stream('11', None)
        self.assertEqual(self.post('studio/recap', {'stream_id':'123'}), recap)
        self.assertEqual(self.post('studio/recap', {'stream_id':'123'}, account=self.b)['sessions'], [])
        self.assertEqual(self.store.broadcaster_overlay('11')['owed'], 99)

    def test_stream_switch_without_offline_poll_keeps_separate_reports(self):
        self.pair()
        self.sync(self.sync()['ticket'])
        self.store.observe_stream('11',{'user_id':'11','id':'124','started_at':datetime.now(timezone.utc).isoformat()})
        self.assertEqual(self.post('studio/recap',{'stream_id':None})['report']['completed'],1)
        self.store.observe_stream('11',None)
        latest = self.post('studio/recap',{'stream_id':None})
        self.assertEqual(latest['report']['completed'],0)
        self.assertEqual(latest['sessions'][1]['ended'], latest['sessions'][0]['started'])

    def test_device_two_channels_automatic_sets_and_daily_stop(self):
        self.store.set_owed('11',631)
        self.store.set_owed('22',412)
        link = self.store.rotate_overlay('11')
        self.pair()
        ticket = self.sync()['ticket']
        self.assertFalse(self.store.broadcaster_overlay('11')['challenge'])
        first = self.sync(ticket)
        self.assertEqual(first,self.sync(ticket))
        second = self.sync(first['ticket'])
        overlay = json.loads(self.call('/api/overlay/'+link)[1])
        self.assertEqual((overlay['owed'],overlay['challenge']['done'],overlay['challenge']['target']),(629,0,1))
        self.assertNotIn('ticket',self.sync(second['ticket']))
        self.assertFalse(self.desktop('status', self.token, {})['allowed'])
        self.assertNotIn('ticket',self.sync())
        self.assertEqual(self.store.profile('11')['owed'],628)
        self.assertEqual(self.store.profile('22')['owed'],412)
        self.assertEqual(self.store.profile('22')['lifetime'],0)
        me = json.loads(self.call('/api/me',token=self.a)[1])
        self.assertTrue(me['desktop']['online'])
        self.assertNotIn(self.token,json.dumps(me))
        self.assertEqual(self.call('/api/me',token=self.token)[0],401)
        self.assertEqual(self.call('/api/owed','POST',self.token,{'owed':0})[0],401)
        self.post('desktop/revoke',{})
        self.sync(status=401)

    def test_paused_offline_stale_and_busy(self):
        self.pair()
        ticket = self.sync()['ticket']
        run = self.post('capture/free',{'target':5,'request_id':str(uuid4())})['challenge']
        self.assertNotIn('ticket',self.sync(ticket))
        self.post('capture/claim',{'run_id':run['id'],'page_id':'chrome'})
        self.assertFalse(self.desktop('status', self.token, {})['allowed'])
        self.sync(status=409)
        self.post('challenge/pause',{'run_id':run['id']})
        self.assertFalse(self.desktop('status', self.token, {})['allowed'])
        self.assertNotIn('ticket',self.sync())
        self.post('capture/end',{'run_id':run['id']})
        self.store.observe_stream('11',None)
        self.assertNotIn('ticket',self.sync())
        self.assertEqual(self.store.profile('11')['lifetime'],0)
