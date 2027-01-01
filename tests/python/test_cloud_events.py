"""Signed fake events; no external Twitch calls or real credentials."""
import hashlib
import hmac
import json
import sqlite3
import tempfile
import unittest
from datetime import datetime, timezone, timedelta
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path

try:
    from cryptography.fernet import Fernet
except ImportError:
    Fernet = None
if Fernet:
    from squat_capture.cloud.store import Store
    from squat_capture.cloud.integrations.twitch.eventsub.events import handle_event
    from squat_capture.cloud.integrations.twitch.eventsub.subscriptions import SCOPES


@unittest.skipUnless(Fernet, 'Install requirements-cloud.txt')
class CloudEventTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.key = Fernet.generate_key()
        self.store = Store(Path(self.tmp.name)/'cloud.sqlite3',self.key)
        for uid in ('11','22'):
            self.store.login({'user_id':uid,'login':'test'+uid},{'access_token':'test'})
        self.rules = dict(reward_id='reward-a',reward_reps=10,sub_reps=5,gift_reps=7,bits_unit=100,bits_reps=2)
        self.store.save_rules('11',self.rules)
        self.secret = 'test-only-webhook-secret-0000000000000000'
        self.now = datetime.now(timezone.utc)
        self.store.enable_listener('11',True)
        for kind in SCOPES:
            self.store.expect_subscription('11',kind,'https://example.test/eventsub')
            self.store.save_subscription('11',kind,'sub-'+kind,'enabled')

    def test_per_event_bonuses_and_independent_switches(self):
        from squat_capture.cloud.integrations.twitch.eventsub.subscriptions import desired
        rules = self.store.save_rules('11', {
            **self.rules, 'trigger_mode':'paid', 'gift_reps':3, 'bits_unit':500, 'bits_reps':10,
            'bits_bundle_enabled':False, 'bits_bundle_reps':0, 'bonuses':[
                dict(kind='bits', unit=1000, reps=10, enabled=True),
                dict(kind='gift', unit=5, reps=3, enabled=True),
                dict(kind='gift', unit=10, reps=1, enabled=False)]})
        event = {'broadcaster_user_id':'11'}
        owed = 0
        for i, (key, quantity, expected) in enumerate([
            ('total',5,18), ('total',10,36), ('total',2,6), ('total',3,9),
            ('bits',1000,30), ('bits',1500,40), ('bits',2000,60), ('bits',1200,30), ('bits',300,0)]):
            kind = 'channel.cheer' if key == 'bits' else 'channel.subscription.gift'
            for _ in range(2):
                self.assertEqual(self.deliver(kind, {**event,key:quantity}, mid=str(i))[0], 204)
            owed += expected
            self.assertEqual(self.store.profile('11')['owed'], owed)
        self.store.save_rules('11', {**rules, 'gift_unit':2})
        self.deliver('channel.subscription.gift', {**event,'total':5}, mid='pairs')
        self.assertEqual(self.store.profile('11')['owed'], owed + 9)
        only = self.store.save_rules('11', {**rules, 'gift_enabled':False, 'bits_enabled':False})
        self.assertTrue({'channel.cheer','channel.subscription.gift'} <= desired(only))
        self.deliver('channel.cheer', {**event,'bits':1000}, mid='bonus-only')
        self.assertEqual(self.store.profile('11')['owed'], owed + 19)
        self.assertEqual(self.store.profile('22')['owed'], 0)

    def test_single_event_thresholds_survive_restarts_and_ignore_replays(self):
        from squat_capture.cloud.integrations.twitch.renewals.subscription_rules import RESUBSCRIPTION, SUBSCRIPTION
        self.store.save_rules('11', {**self.rules, 'trigger_mode':'both', 'sub_unit':2,
            'reward_unit':2, 'fries_unit':2, 'fries_reward_id':'feed', 'reward_daily_limit':2})
        sub = dict(broadcaster_user_id='11', is_gift=False, tier='1000', user_id='42', cumulative_months=3)
        self.deliver(SUBSCRIPTION, sub, mid='first')
        self.deliver(RESUBSCRIPTION, sub, mid='paired')
        self.assertEqual(self.store.profile('11')['owed'], 0)
        self.store = Store(self.store.path, self.key)
        self.deliver(SUBSCRIPTION, {**sub, 'user_id':'43'}, mid='second')
        self.assertEqual(self.store.profile('11')['owed'], 5)
        for i, (reward, viewer, expected) in enumerate([
            ('reward-a','41',5), ('feed','41',5), ('reward-a','41',5),
            ('reward-a','42',15), ('feed','42',14)]):
            event = {**self.redemption(), 'user_id':viewer, 'id':str(i), 'reward':{'id':reward},
                     'redeemed_at':self.now.isoformat()}
            for retry in ('a', 'b'):
                self.deliver('channel.channel_points_custom_reward_redemption.add', event, mid=retry+str(i))
            self.assertEqual(self.store.profile('11')['owed'], expected)

    def test_capped_redemption_does_not_advance_a_batch_and_failure_rolls_back(self):
        from squat_capture.cloud.integrations.twitch.eventsub.events import REDEMPTION
        self.store.save_rules('11', dict(self.rules, trigger_mode='both', reward_unit=2, reward_daily_limit=1))

        def redeem(key, viewer):
            payload = dict(self.redemption(), id=key, user_id=viewer, redeemed_at=self.now.isoformat())
            return self.store.receive_event('11', REDEMPTION, key, payload)

        self.assertTrue(redeem('first', '55'))
        self.assertTrue(redeem('blocked', '55'))
        self.store.set_owed('11', 1000000000)
        with self.assertRaisesRegex(ValueError, 'Counter limit'):
            redeem('second', '56')
        with self.store.connection() as db:
            self.assertEqual(db.execute('SELECT progress FROM reward_batches').fetchone()[0], 1)
            self.assertEqual(db.execute('SELECT COUNT(*) FROM point_redemption_usage').fetchone()[0], 1)
            self.assertEqual(db.execute('SELECT COUNT(*) FROM event_receipts').fetchone()[0], 2)
        self.store.set_owed('11', 0)
        self.assertTrue(redeem('second', '56'))
        self.assertFalse(redeem('second', '56'))
        self.assertEqual(self.store.profile('11')['owed'], 10)

    def test_new_cloud_accounts_use_stream_support_schedule(self):
        rules = self.store.rules('22')
        self.assertEqual({key:rules[key] for key in ('sub_reps','gift_reps','bits_unit','bits_reps',
                                                     'bits_bundle_unit','bits_bundle_reps')},
                         {'sub_reps':5,'gift_reps':5,'bits_unit':500,'bits_reps':10,
                          'bits_bundle_unit':1000,'bits_bundle_reps':30})
        total = 0
        for amount,expected in ((499,0),(500,10),(999,10),(1000,30),(1500,40),(2000,60)):
            self.store.receive_event('22','channel.cheer',str(amount),
                                     {'broadcaster_user_id':'22','bits':amount})
            total += expected
            self.assertEqual(self.store.profile('22')['owed'],total)

    def signed(self, kind, event, mid='m1', uid='11', message_type='notification', stamp=None):
        body = {'subscription':{'id':'sub-'+kind,'type':kind,'version':'1','condition':{'broadcaster_user_id':uid},'transport':{'method':'webhook','callback':'https://example.test/eventsub'}},'event':event,'challenge':'challenge-value'}
        raw = json.dumps(body).encode()
        stamp = (stamp or self.now).isoformat()
        headers = {'Twitch-Eventsub-Message-Id':mid,'Twitch-Eventsub-Message-Timestamp':stamp,'Twitch-Eventsub-Message-Type':message_type}
        headers['Twitch-Eventsub-Message-Signature'] = 'sha256='+hmac.new(self.secret.encode(),mid.encode()+stamp.encode()+raw,hashlib.sha256).hexdigest()
        return headers,raw

    def deliver(self,kind,event,**kwargs):
        headers,raw = self.signed(kind,event,**kwargs)
        return handle_event(self.store,self.secret,headers,raw,now=self.now)

    def redemption(self):
        return {'broadcaster_user_id':'11','id':'redeem-1','reward':{'id':'reward-a'},'user_name':'Viewer'}

    def test_redemptions_persist_and_dedup_across_message_ids(self):
        kind = 'channel.channel_points_custom_reward_redemption.add'
        self.store.set_owed('11',12)
        self.assertEqual(self.deliver(kind,self.redemption())[0],204)
        self.assertEqual(self.deliver(kind,self.redemption(),mid='different')[0],204)
        restored = Store(self.store.path,self.key)
        self.assertEqual(restored.profile('11')['owed'],12)
        self.assertEqual(restored.profile('11')['lifetime'],0)
        self.assertEqual(len(restored.queue('11')),1)
        self.assertEqual(restored.queue('11')[0]['target'],10)
        self.assertEqual(restored.queue('22'),[])
        self.assertEqual(restored.profile('22')['owed'],0)

    def test_cloud_overlay_ranks_named_paid_support_during_current_stream(self):
        from squat_capture.cloud.live.challenges.challenges import Challenges

        Challenges(self.store)
        sub = 'channel.subscribe'
        event = {'broadcaster_user_id':'11', 'is_gift':False, 'user_id':'123', 'user_name':'PrimeViewer'}
        self.deliver(sub, event, mid='earlier-stream')
        with self.store.connection() as db:
            db.execute('UPDATE event_receipts SET created=0')
        self.store.observe_stream('11', {'user_id':'11', 'id':'live-id',
                                         'started_at':(self.now - timedelta(seconds=10)).isoformat()})
        self.deliver(sub, event, mid='first')
        self.deliver(sub, event, mid='first')
        self.deliver(sub, {**event, 'user_name':'PrimeViewerRenamed'}, mid='second')
        self.deliver('channel.cheer', {**event, 'is_anonymous':True, 'bits':100}, mid='anon')
        overlay = self.store.overlay(self.store.rotate_overlay('11'), include_stream=True, include_challenge=True)
        self.assertEqual(overlay['supporters'], [{'viewer':'PrimeViewerRenamed', 'added':10,
            'contributions':[{'kind':'sub', 'currency':None, 'quantity':'2', 'partial':False}]}])
        self.assertEqual(overlay['latest_supporter'], {'viewer':'PrimeViewerRenamed', 'added':5,
                         'support':{'kind':'sub', 'quantity':'1', 'currency':None}})

        token = self.store.rotate_overlay('11')
        with self.store.connection() as db:
            db.execute('UPDATE stream_sessions SET completed=38 WHERE user_id=?', ('11',))
        self.store.stream_unavailable('11')
        overlay = self.store.overlay(token, include_stream=True, include_challenge=True)
        self.assertEqual(overlay['stream']['last_completed'], 38)
        self.assertEqual(overlay['supporters'], [{'viewer':'PrimeViewerRenamed', 'added':10,
            'contributions':[{'kind':'sub', 'currency':None, 'quantity':'2', 'partial':False}]}])
        self.store.observe_stream('11', None)
        self.deliver(sub, {**event, 'user_name':'OfflineViewer'}, mid='offline')
        with self.store.connection() as db:
            db.execute("UPDATE event_receipts SET created=(SELECT ended + 1 FROM stream_sessions WHERE user_id='11') "
                       "WHERE event_key=?", (sub + ':offline',))
        overlay = self.store.overlay(token, include_stream=True, include_challenge=True)
        self.assertEqual(overlay['supporters'], [{'viewer':'PrimeViewerRenamed', 'added':10,
            'contributions':[{'kind':'sub', 'currency':None, 'quantity':'2', 'partial':False}]}])

    def test_latest_supporter_reports_original_bits_quantity(self):
        from squat_capture.cloud.live.challenges.challenges import Challenges

        Challenges(self.store)
        self.deliver('channel.cheer', {'broadcaster_user_id':'11', 'user_name':'Cheerer', 'bits':500}, mid='named-bits')
        latest = self.store.overlay(self.store.rotate_overlay('11'), include_stream=True, include_challenge=True)
        self.assertEqual(latest['latest_supporter']['support'], {'kind':'bits', 'quantity':'500', 'currency':None})

    def test_leaderboard_totals_keep_original_units_and_currencies(self):
        with self.store.connection() as db:
            receipts = [
                ('channel.subscribe', 5, None, None),
                ('channel.subscription.message', 5, None, None),
                ('channel.subscription.gift', 20, 4, None),
                ('manual-prime-sub', 5, None, None),
                ('manual-leaderboard-resub', 5, None, None),
                ('channel.subscription.gift', 25, None, None),
                ('channel.cheer', 10, 500, None),
                ('channel.cheer', 30, None, None),
                ('streamlabs', 5, '5.25', 'USD'),
                ('streamelements', 3, '2.10', 'USD'),
                ('streamelements', 5, '5', 'CAD'),
                ('channel.channel_points_custom_reward_redemption.add', 1, None, None),
            ]
            for index, (kind, added, quantity, currency) in enumerate(receipts):
                key = str(index)
                self.store.insert_event_receipt(db, '11', key, kind, added, 120)
                self.store.record_support_viewer(db, '11', key, 'Viewer')
                if quantity is not None:
                    self.store.record_support_quantity(db, '11', key, quantity, currency)
            [entry] = self.store.supporters_between(db, '11', 100, 200)
        self.assertEqual(entry['added'], 118)
        self.assertEqual([(x['kind'], x['quantity'], x['currency'], x['partial']) for x in entry['contributions']], [
            ('sub', '2', None, False), ('resub', '2', None, False),
            ('gift', '5', None, True), ('bits', '500', None, True),
            ('donation', '5', 'CAD', False), ('donation', '7.35', 'USD', False),
        ])

    def test_overlay_support_and_completion_have_calendar_cutoffs(self):
        from datetime import datetime, timezone
        from unittest.mock import patch
        from squat_capture.cloud.live.challenges.challenges import Challenges

        Challenges(self.store)
        token = self.store.rotate_overlay('11')
        now = datetime(2026, 12, 9, 12, tzinfo=timezone.utc).timestamp()
        with self.store.connection() as db:
            db.execute("INSERT INTO broadcaster_rep_limits VALUES ('11', 0, 'America/Los_Angeles')")
            for key, day, hour, amount in [('before-month',1,7,100), ('month',1,8,20),
                                           ('before-week',7,7,10), ('week',7,8,5)]:
                at = datetime(2026, 12, day, hour, tzinfo=timezone.utc).timestamp()
                self.store.insert_event_receipt(db, '11', key, 'channel.subscribe', amount, at)
                self.store.record_support_viewer(db, '11', key, 'Viewer', '123')
                db.execute('INSERT INTO broadcaster_rep_log(user_id,recorded,reps) VALUES(?,?,?)', ('11', at, amount))
            for hour, reps in [(7, 6), (8, 2)]:
                at = datetime(2026, 12, 9, hour, tzinfo=timezone.utc).timestamp()
                db.execute('INSERT INTO broadcaster_rep_log(user_id,recorded,reps) VALUES(?,?,?)', ('11', at, reps))
        with patch('squat_capture.cloud.rewards.settlement.event_repository.time.time', return_value=now):
            result = self.store.overlay(token, include_stream=True, include_challenge=True)
        self.assertEqual(result['supporters'], [])
        self.assertEqual(result['supporter_periods'], {
            'weekly': [{'viewer':'Viewer', 'added':5, 'contributions':[
                {'kind':'sub', 'currency':None, 'quantity':'1', 'partial':False}]}],
            'monthly': [{'viewer':'Viewer', 'added':35, 'contributions':[
                {'kind':'sub', 'currency':None, 'quantity':'3', 'partial':False}]}],
        })
        self.assertEqual(result['completed_periods'], {'today':2, 'weekly':13, 'monthly':43})

    def test_resub_retries_and_cross_type_notifications_credit_only_once(self):
        from squat_capture.cloud.integrations.twitch.renewals.subscription_rules import RESUBSCRIPTION, SUBSCRIPTION

        for viewer, first in (('123', SUBSCRIPTION), ('124', RESUBSCRIPTION)):
            event = {'broadcaster_user_id':'11', 'user_id':viewer, 'user_name':'Subscriber',
                     'tier':'1000', 'is_gift':False, 'cumulative_months':12}
            second = RESUBSCRIPTION if first == SUBSCRIPTION else SUBSCRIPTION
            self.assertEqual(self.deliver(first, event, mid=viewer+'1')[0], 204)
            self.assertEqual(self.deliver(second, event, mid=viewer+'2')[0], 204)
            self.assertEqual(self.deliver(RESUBSCRIPTION, event, mid=viewer+'3')[0], 204)
            self.assertEqual(self.deliver(RESUBSCRIPTION, {**event, 'cumulative_months':13}, mid=viewer+'4')[0], 204)
        self.assertEqual(self.store.profile('11')['owed'], 20)

    def test_concurrent_duplicate_is_atomic(self):
        with ThreadPoolExecutor(max_workers=5) as pool:
            results = list(pool.map(lambda _: self.store.receive_event('11','channel.channel_points_custom_reward_redemption.add','m',self.redemption()),range(10)))
        self.assertEqual(sum(results),1)
        self.assertEqual(self.store.profile('11')['owed'],0)
        self.assertEqual(len(self.store.queue('11')),1)

    def test_points_rewards_share_one_daily_budget_by_viewer(self):
        kind = 'channel.channel_points_custom_reward_redemption.add'
        self.store.save_rules('11', {**self.rules, 'trigger_mode':'both', 'reward_reps':1,
                                     'fries_reward_id':'fries', 'reward_daily_limit':5})
        self.store.set_owed('11', 10)
        with self.store.connection() as db:
            db.execute('INSERT INTO broadcaster_rep_limits VALUES(?,?,?)', ('11', 0, 'America/Los_Angeles'))
        before_midnight = '2026-06-10T06:59:00+00:00'
        after_midnight = '2026-06-10T07:00:00+00:00'

        def redeem(number, reward='reward-a', viewer='55', at=before_midnight):
            return self.deliver(kind, {**self.redemption(), 'id':str(number), 'reward':{'id':reward},
                                       'user_id':viewer, 'redeemed_at':at}, mid=str(number))[0]

        for index, reward in enumerate(('unrelated', 'reward-a', 'fries', 'reward-a', 'fries', 'reward-a')):
            self.assertEqual(redeem(index, reward), 204)
        self.assertEqual(redeem(2, 'fries'), 204)
        self.assertEqual(redeem(6), 204)
        self.assertEqual(self.store.profile('11')['owed'], 11)
        self.assertEqual(self.store.queue('11'), [])
        self.assertEqual(redeem(7, viewer='56'), 204)
        self.assertEqual(redeem(8, at=after_midnight), 204)
        self.assertEqual(self.deliver('channel.cheer', {'broadcaster_user_id':'11','bits':100}, mid='cheer')[0], 204)
        self.assertEqual(self.store.profile('11')['owed'], 15)

    def test_fries_reward_reduces_owed_in_paid_mode_only_once(self):
        from squat_capture.cloud.live.challenges.challenges import Challenges
        from squat_capture.cloud.integrations.twitch.eventsub.subscriptions import REDEMPTION, desired

        Challenges(self.store)
        rules = {**self.rules, 'trigger_mode':'paid', 'fries_reward_id':'fries'}
        self.assertEqual(self.store.save_rules('11', rules)['fries_reps'], 1)
        self.assertIn(REDEMPTION, desired(self.store.rules('11')))
        with self.assertRaises(ValueError):
            self.store.save_rules('11', {**rules, 'fries_reward_id':rules['reward_id']})
        token = self.store.rotate_overlay('11')
        other_token = self.store.rotate_overlay('22')
        self.store.receive_event('11', 'channel.subscribe', 'sub',
                                 {'broadcaster_user_id':'11','is_gift':False,'user_name':'Gifter'})
        with self.store.connection() as db:
            db.execute('UPDATE users SET lifetime=7 WHERE id=?', ('11',))
        fries = {**self.redemption(), 'reward':{'id':'fries'}, 'user_name':'Jade'}
        self.assertEqual(self.deliver(REDEMPTION, fries)[0], 204)
        self.assertEqual(self.deliver(REDEMPTION, fries, mid='retry')[0], 204)
        state = self.store.overlay(token, include_challenge=True)
        self.assertEqual((state['owed'], state['lifetime']), (4, 7))
        self.assertEqual(state['fries']['viewer'], 'Jade')
        self.assertEqual(state['fries']['removed'], 1)
        self.assertNotIn('fries', self.store.overlay(other_token, include_challenge=True))
        self.assertFalse(self.store.queue('11'))

        self.store.set_owed('11', 0)
        self.assertEqual(self.deliver(REDEMPTION, {**fries, 'id':'floor'}, mid='floor')[0], 204)
        self.assertEqual(self.store.overlay(token, include_challenge=True)['fries']['removed'], 0)
        self.assertEqual(self.store.profile('11')['owed'], 0)
        self.store.save_rules('11', {**rules, 'fries_reward_id':''})
        self.assertNotIn(REDEMPTION, desired(self.store.rules('11')))

    def test_redemption_can_queue_at_owed_limit(self):
        self.store.set_owed('11',1000000000)
        self.assertEqual(self.deliver('channel.channel_points_custom_reward_redemption.add',self.redemption())[0],204)
        self.assertEqual(self.store.profile('11')['owed'],1000000000)
        self.assertEqual(self.store.queue('11')[0]['target'],10)
        with self.store.connection() as db:
            receipt=db.execute('SELECT amount FROM event_receipts WHERE user_id=?',('11',)).fetchone()
        self.assertEqual(receipt['amount'],0)

    def test_support_adds_owed_without_queue_and_gifts_not_doubled(self):
        self.deliver('channel.subscribe',{'broadcaster_user_id':'11','is_gift':False},mid='sub')
        self.deliver('channel.subscribe',{'broadcaster_user_id':'11','is_gift':True},mid='gift-recipient')
        self.deliver('channel.subscription.gift',{'broadcaster_user_id':'11','total':3},mid='gift')
        self.deliver('channel.subscription.gift',{'broadcaster_user_id':'11','total':3},mid='gift')
        self.deliver('channel.cheer',{'broadcaster_user_id':'11','bits':250},mid='bits')
        self.assertEqual(self.store.profile('11')['owed'],30)
        self.assertEqual(self.store.queue('11'),[])

    def test_bits_bundles_are_per_event_and_deduplicated(self):
        self.store.save_rules('11',{**self.rules,'bits_reps':1,'bits_bundle_unit':1000,'bits_bundle_reps':15})
        total=0
        for amount, expected in [(99,0),(100,1),(500,5),(999,9),(1000,15),(1200,17),(2000,30)]:
            event={'broadcaster_user_id':'11','bits':amount}
            for _ in range(2):self.assertEqual(self.deliver('channel.cheer',event,mid=str(amount))[0],204)
            total+=expected
            self.assertEqual(self.store.profile('11')['owed'],total)
        self.assertEqual(self.store.queue('11'),[])
        self.assertEqual(self.store.profile('22')['owed'],0)
        restored=Store(self.store.path,self.key)
        self.assertEqual(restored.rules('11')['bits_bundle_reps'],15)
        # An older client still sending six rule fields must not erase the bundle.
        restored.save_rules('11',{**self.rules,'bits_reps':1})
        self.assertEqual(restored.rules('11')['bits_bundle_reps'],15)
        for patch_values in ({'bits_bundle_unit':100},{'bits_bundle_unit':150},
                             {'bits_bundle_reps':-1},{'bits_bundle_unit':True}):
            with self.assertRaises(ValueError):restored.save_rules('11',{**restored.rules('11'),**patch_values})
        restored.save_rules('11',{**restored.rules('11'),'bits_reps':0})
        restored.receive_event('11','channel.cheer','disabled',{'broadcaster_user_id':'11','bits':1000})
        self.assertEqual(restored.profile('11')['owed'],total,'Base 0 disables all Bits, including bundles')

    def test_switches_persist_and_control_eventsub_and_credits(self):
        from squat_capture.cloud.integrations.twitch.eventsub.subscriptions import desired, REDEMPTION
        rules = self.store.save_rules('11', {
            **self.rules, 'trigger_mode':'both', 'bits_unit':250, 'bits_bundle_unit':750,
            'bits_enabled':False, 'bits_bundle_enabled':True, 'sub_enabled':False, 'gift_enabled':False,
            'reward_enabled':False, 'fries_enabled':False, 'fries_reward_id':'fries',
            'reward_daily_limit':1,
        })
        restored = Store(self.store.path, self.key)
        self.assertEqual(restored.rules('11'), rules)
        self.assertEqual(desired(rules), {'channel.cheer'})
        self.assertTrue(restored.rules('22')['sub_enabled'])
        event = {'broadcaster_user_id':'11'}
        for index, (kind, payload) in enumerate([
            ('channel.subscribe', {'is_gift':False}),
            ('channel.subscription.gift', {'total':3}),
            (REDEMPTION, {'reward':{'id':'reward-a'}, 'id':'order'}),
            ('channel.cheer', {'bits':500}),
            ('channel.cheer', {'bits':1750}),
            (REDEMPTION, {'reward':{'id':'fries'}, 'id':'meal'}),
        ]):
            for _ in range(2):
                self.assertEqual(self.deliver(kind, {**event, **payload}, mid=str(index))[0], 204)
        self.assertEqual(restored.profile('11')['owed'], 60)
        self.assertFalse(restored.queue('11'))
        rules = restored.save_rules('11', {**rules, 'bits_enabled':True, 'bits_bundle_enabled':False,
                                           'gift_enabled':True, 'fries_enabled':True, 'reward_daily_limit':0})
        self.assertEqual(desired(rules), {'channel.cheer', 'channel.subscription.gift', REDEMPTION})
        restored.receive_event('11','channel.cheer','small',{**event,'bits':1000})
        restored.receive_event('11','channel.subscription.gift','gift',{**event,'total':2})
        restored.receive_event('11',REDEMPTION,'feed',{**event,'id':'other','reward':{'id':'fries'}})
        self.assertEqual(restored.profile('11')['owed'], 60 + 8 + 14 - 1)
        self.assertEqual(rules['reward_id'], 'reward-a')
        self.assertEqual(rules['fries_reward_id'], 'fries')
        self.assertEqual(rules['bits_bundle_reps'], 30)

    def test_disabled_tier_does_not_constrain_active_tier(self):
        values = {**self.rules, 'bits_unit':300, 'bits_bundle_unit':1000}
        for switches in ({'bits_enabled':False}, {'bits_bundle_enabled':False}):
            self.store.save_rules('11', {**values, 'bits_enabled':True, 'bits_bundle_enabled':True, **switches})
            with self.assertRaises(ValueError):
                self.store.save_rules('11', {**values, 'bits_enabled':True, 'bits_bundle_enabled':True})
            for key in switches:
                self.assertIs(self.store.rules('11')[key], False)
        for bad in (0, 'false', None, []):
            with self.assertRaisesRegex(ValueError, 'switch'):
                self.store.save_rules('11',{**self.rules, 'sub_enabled':bad})

    def test_legacy_bits_rules_migrate_without_changing_the_rate(self):
        path=Path(self.tmp.name)/'legacy.sqlite3'
        with closing(sqlite3.connect(path)) as db, db:
            db.execute("CREATE TABLE rules(user_id TEXT PRIMARY KEY,reward_id TEXT DEFAULT '',reward_reps INTEGER DEFAULT 10,sub_reps INTEGER DEFAULT 0,gift_reps INTEGER DEFAULT 0,bits_unit INTEGER DEFAULT 100,bits_reps INTEGER DEFAULT 0)")
            db.execute("INSERT INTO rules(user_id,bits_reps) VALUES('11',2)")
        migrated=Store(path,self.key)
        rule=migrated.rules('11')
        self.assertEqual(rule['bits_reps'],2)
        self.assertEqual(rule['bits_bundle_reps'],0)
        self.assertEqual(rule['bits_bundle_unit'],1000)

    def test_invalid_signatures_stale_and_future_rejected(self):
        headers,raw = self.signed('channel.subscribe',{'broadcaster_user_id':'11','is_gift':False})
        self.assertEqual(handle_event(self.store,self.secret,headers,raw+b' ',self.now)[0],403)
        self.assertEqual(handle_event(self.store,'',headers,raw,self.now)[0],503)
        for stamp in (self.now-timedelta(minutes=11),self.now+timedelta(minutes=2)):
            self.assertEqual(self.deliver('channel.subscribe',{},stamp=stamp)[0],403)
        self.assertEqual(self.store.profile('11')['owed'],0)

    def test_cross_broadcaster_and_unknown_users_rejected(self):
        self.assertEqual(self.deliver('channel.subscribe',{'broadcaster_user_id':'22','is_gift':False})[0],400)
        self.assertEqual(self.deliver('channel.subscribe',{'broadcaster_user_id':'33','is_gift':False},uid='33')[0],400)
        self.assertEqual(self.store.profile('11')['owed'],0)

    def test_verification_requires_signature_and_echoes_only_challenge(self):
        self.assertEqual(self.deliver('channel.subscribe',{},message_type='webhook_callback_verification'),(200,b'challenge-value'))

    def test_disabled_unmatched_and_invalid_rules(self):
        self.store.save_rules('22',{**self.store.rules('22'),'sub_reps':0,'gift_reps':0,'bits_reps':0})
        self.assertEqual(self.store.rules('22')['sub_reps'],0)
        other = self.redemption(); other['reward']['id']='unmatched'
        self.deliver('channel.channel_points_custom_reward_redemption.add',other)
        self.assertEqual(self.store.profile('11')['owed'],0)
        for change in ({'sub_reps':True},{'bits_unit':0},{'gift_reps':-1},{'user_id':'22'}):
            with self.assertRaises(ValueError): self.store.save_rules('11',{**self.rules,**change})

    def test_revocation_and_disabled_listener_reject_notifications(self):
        self.assertEqual(self.deliver('channel.subscribe',{},message_type='revocation')[0],204)
        self.assertEqual(self.store.listener('11')['message'],'subscription_revoked')
        self.assertEqual(self.deliver('channel.subscribe',{'broadcaster_user_id':'11','is_gift':False})[0],400)
        self.store.enable_listener('11',False)
        self.assertEqual(self.deliver('channel.cheer',{'broadcaster_user_id':'11','bits':200})[0],400)
        self.assertEqual(self.store.profile('11')['owed'],0)

    def test_no_registered_subscription_cannot_verify(self):
        self.store.forget_subscription('11','channel.subscribe')
        self.assertEqual(self.deliver('channel.subscribe',{},message_type='webhook_callback_verification')[0],400)

    def test_failure_rolls_back_receipt_and_can_retry(self):
        self.store.set_owed('11',1000000000)
        self.assertEqual(self.deliver('channel.subscribe',{'broadcaster_user_id':'11','is_gift':False})[0],400)
        self.store.set_owed('11',0)
        self.assertEqual(self.deliver('channel.subscribe',{'broadcaster_user_id':'11','is_gift':False})[0],204)
        self.assertEqual(self.store.profile('11')['owed'],5)
