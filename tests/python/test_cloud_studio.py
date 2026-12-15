"""HTTP tests with two throwaway channels. Never contact Twitch or Stripe."""
from datetime import datetime, timezone
import json
from io import BytesIO
from queue import Queue
from zipfile import ZipFile
import unittest
from uuid import uuid4
from unittest.mock import patch, Mock
from dataclasses import replace

if __package__:
    from . import test_cloud
else:
    import test_cloud

if test_cloud.Fernet:
    from squat_capture.cloud.chat import ChatWorker, SCOPES
    from squat_capture.cloud.studio import DEFAULT_THEME
    from squat_capture.cloud.plans import Plans
    from squat_capture.cloud.oauth import TwitchOAuth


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

    def test_twitch_identity_switch_chat_and_existing_scope_preservation(self):
        self.store.login({'user_id':'11','login':'alice'},{'access_token':'mock','scopes':['bits:read']})
        self.oauth.authorize_url.side_effect=None
        self.oauth.authorize_url.return_value='https://example.org'
        self.assertEqual(self.call('/auth/twitch?chat=1',token=self.a)[0],303)
        self.assertTrue(self.oauth.authorize_url.call_args.kwargs['events'])
        self.assertTrue(self.oauth.authorize_url.call_args.kwargs['chat'])
        self.assertEqual(self.call('/auth/twitch?chat=1',token=self.b)[0],303)
        self.assertFalse(self.oauth.authorize_url.call_args.kwargs['events'])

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
        self.sync(status=409)
        self.post('challenge/pause',{'run_id':run['id']})
        self.assertNotIn('ticket',self.sync())
        self.post('capture/end',{'run_id':run['id']})
        self.store.observe_stream('11',None)
        self.assertNotIn('ticket',self.sync())
        self.assertEqual(self.store.profile('11')['lifetime'],0)

    def test_guidance_theme_history_and_isolation(self):
        self.post('studio/setup',{'done':True})
        self.assertTrue(self.store.studio.public('11')['setup'])
        self.assertFalse(self.store.studio.public('22')['setup'])
        self.post('studio/theme',{'theme':{'palette':'url(test)'}},400)
        theme = dict(DEFAULT_THEME,palette='mint',leaders=False)
        self.post('studio/theme',{'theme':theme})
        self.assertEqual(self.store.broadcaster_overlay('11')['theme'],theme)
        self.assertNotIn('theme',self.store.broadcaster_overlay('22'))
        self.pair()
        self.sync(self.sync()['ticket'])
        self.store.receive_event('11','channel.subscribe','new',{
            'broadcaster_user_id':'11','user_id':'33','user_name':'Viewer','is_gift':False})
        year = datetime.now(timezone.utc).year
        report = self.post('studio/history',{'year':year})
        self.assertEqual(len(report['months']),12)
        self.assertEqual((report['completed'],report['streams'],report['contributors'],report['added']),(1,1,1,5))
        self.assertEqual(self.post('studio/history',{'year':year},account=self.b)['completed'],0)

    def test_free_quota_owner_grant_and_revoke(self):
        items = []
        for i in range(4):
            data={'title':'Custom '+str(i),'completion':'manual','target':1,'request_id':str(uuid4())}
            items.append(self.post('interactions/create',data,account=self.b,status=409 if i==3 else 200))
        grant = {'login':'bob','enabled':True}
        self.post('plans/grant',grant,409,account=self.b)
        pro = {'theme':dict(DEFAULT_THEME,palette='arcade')}
        self.post('studio/theme',pro,409,account=self.b)
        self.post('plans/grant',grant)
        self.post('studio/theme',pro,account=self.b)
        self.post('interactions/create',data,account=self.b)
        self.post('plans/grant',dict(grant,enabled=False))
        self.assertEqual(self.store.studio.public('22')['theme']['palette'],'classic')
        self.assertEqual(len(self.store.interactions.snapshot('22')['types']),6)
        self.post('interactions/remove',{'kind':items[0]['id']},account=self.b)
        self.assertEqual(len(self.store.interactions.snapshot('22')['types']),5)

    def test_chat_opt_in_dedupe_and_read_only(self):
        self.post('studio/chat',{'enabled':True},409)
        url = TwitchOAuth('client','secret','https://example.org').authorize_url('test',chat=True)
        self.assertIn('user%3Aread%3Achat',url)
        self.assertNotIn('bits%3Aread',url)
        self.store.login({'user_id':'11','login':'alice'},{'access_token':'mock','scopes':list(SCOPES)})
        self.post('studio/chat',{'enabled':True})
        worker = ChatWorker(self.store,None,'app','11')
        worker.seen,worker.next_message = {},0
        worker.call = Mock(return_value={'is_sent':True})
        event = {'message_id':'test','chatter_user_id':'3','broadcaster_user_id':'11','message':{'text':'!squats'}}
        worker.respond(dict(event,broadcaster_user_id='22'))
        worker.respond(dict(event,chatter_user_id='11'))
        worker.respond(event)
        worker.next_message=0
        worker.respond(event)
        worker.call.assert_called_once()
        self.assertEqual(worker.call.call_args.args[2]['sender_id'],'11')
        self.assertEqual(self.store.profile('11')['owed'],0)
        from squat_capture.cloud.chat import answer
        for command in ('!exerfries','!today','!top','!challenges'):
            self.assertTrue(answer(self.store,'11',dict(event,message={'text':command})))
        self.post('studio/chat',{'enabled':False})
        worker.respond(dict(event,message_id='different'))
        worker.call.assert_called_once()

    def test_stripe_test_only_and_server_verified_price(self):
        plans = Plans(self.store,replace(self.settings,stripe_test_key='sk_test_example',stripe_price='price_one'))
        sub = {'customer':'cus_11','status':'active','items':{'data':[{'price':{'id':'price_one'}}]}}
        with patch.object(plans,'stripe',side_effect=[{'id':'cus_11'},{'data':[]},
                {'url':'https://checkout.stripe.com/test'},{'data':[sub]},{'data':[]}]):
            self.assertIn('checkout.stripe.com',plans.checkout('11')['url'])
            self.assertFalse(plans.public('11')['pro'])
            self.assertTrue(plans.refresh('11')['pro'])
            self.assertFalse(plans.public('22')['pro'])
            with self.store.connection() as db:
                db.execute("UPDATE memberships SET paid_until=1 WHERE user_id='11'")
            plans.renew()
            self.assertFalse(plans.public('11')['pro'])
        self.assertFalse(Plans(self.store,replace(self.settings,stripe_test_key='sk_live_invalid',stripe_price='price_one')).enabled)
