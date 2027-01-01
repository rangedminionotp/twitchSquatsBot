import json
import tempfile
import unittest
from copy import deepcopy
from pathlib import Path
from unittest.mock import Mock, patch

from cryptography.fernet import Fernet

from squat_capture.cloud.reports.activity.activity import ActivityHistory
from squat_capture.cloud.reports.activity.activity_queries import ActivityQueries
from squat_capture.cloud.reports.leaderboard.leaderboard import leaderboard
from squat_capture.cloud.reports.leaderboard.leaderboard_repository import LeaderboardRepository
from squat_capture.cloud.integrations.twitch.eventsub.events import CHEER, GIFT, REDEMPTION
from squat_capture.cloud.overlay.studio.overlay_design import DEFAULT_THEME
from squat_capture.cloud.overlay.studio.overlay_previews import OverlayPreviews
from squat_capture.cloud.auth.token_hash import digest
from squat_capture.cloud.overlay.studio.overlay_studio import OverlayStudio, ProAccess
from squat_capture.cloud.live.challenges.rep_rules import ChallengeConflict
from squat_capture.cloud.store import Store
from squat_capture.cloud.overlay.studio.studio_publication import Publications
from squat_capture.cloud.overlay.studio.studio_schema import ACTIONS, AVAILABLE, ASSETS, LIMITS, validate_document
from squat_capture.cloud.integrations.twitch.eventsub.subscriptions import has_points


def rule(key, kind, slot=None):
    return dict(id=key, enabled=True, trigger=dict(type=kind, slotId=slot, props={}),
                tiers=[dict(id=key+'-min', min=1, exact=False, action=dict(
                    id=key+'-act', type='clip', props=dict(volume=0, picks=['choco-rush'])))])


def template():
    return dict(DEFAULT_THEME, animation='off', subVolume=0, setAnimations=[], template=dict(
        schemaVersion=2, id='test', classic=False, inheritAlerts=False, name='Testing',
        layers=[dict(id='my-count', type='count', visible=False, props={})],
        slots=[dict(id=k, kind='reward', label='Coffee') for k in ['a', 'b']],
        rules=[rule('drink-a', 'points', 'a'), rule('drink-b', 'points', 'b'),
               rule('cheers', 'bits'), rule('gifts', 'gift')]))


class StudioContractTests(unittest.TestCase):
    def test_capacity_boundaries(self):
        doc = template()['template']
        doc['name'] = 'x' * LIMITS['nameLength']
        doc['slots'] = [dict(id=f'slot{i}', kind='reward' if i < LIMITS['rules'] else 'metric',
                             label='Test') for i in range(LIMITS['slots'])]
        doc['rules'] = [rule(f'event{i}', 'points', f'slot{i}') for i in range(LIMITS['rules'])]
        validate_document(doc)
        doc['rules'].append(rule('extra', 'bits'))
        with self.assertRaises(ValueError):
            validate_document(doc)
        doc['rules'].pop()
        doc['slots'].append(dict(id='extra', kind='metric', label='Test'))
        with self.assertRaises(ValueError):
            validate_document(doc)

    def test_manual_preview_survives_reconnect_but_expires_at_eight_seconds(self):
        now = 10
        previews = OverlayPreviews(lambda _: digest('local'), clock=lambda: now, rules=None)
        previews.publish('1', 'surprise')
        first = previews.current('local')
        self.assertEqual(first['animation'], 'surprise')
        now += 7
        self.assertEqual(previews.current('local'), first)
        self.assertIsNone(previews.current('other'))
        now += 1
        self.assertIsNone(previews.current('local'))

    def test_saved_preview_uses_the_configured_tip_currency_bonus_and_caps(self):
        tip = dict(currency='EUR', unit='1', squats=2, enabled=False, per_tip_limit=24, daily_limit=23)
        rules = dict(trigger_mode='both', bonuses=[dict(kind='streamlabs', enabled=True, unit='10', reps=5)])
        rewards = dict(rules=rules, donations=dict(streamlabs=tip))
        before = deepcopy(rewards)
        previews = OverlayPreviews(lambda _: digest('local'), rules=None, rewards=lambda _: rewards)
        studio = Mock()
        event = rule('tip', 'donation')
        event['tiers'][0]['min'] = 10
        studio.public.return_value = dict(revision='v', theme=dict(template=dict(rules=[event])))
        previews.saved_rule(studio, '1', 'v', 'tip', 'tip-min', 'choco-rush')
        signal = previews.current('local')
        self.assertEqual((signal['currency'], signal['quantity'], signal['added']), ('EUR', 10, 23))
        self.assertEqual(rewards, before)


class StudioTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.store = Store(Path(tmp.name)/'local.db', Fernet.generate_key())
        self.studio = OverlayStudio(self.store.connection, self.store.overlays, access=ProAccess('1'))
        self.publisher = Publications(self.studio, lambda uid: [
            dict(id=uid+suffix, enabled=True) for suffix in ['-coffee', '-beans']])
        for uid in ('1', '2'):
            self.store.login({'user_id':uid, 'login':'user'+uid}, {'access_token':'LOCAL'})
        self.url = self.store.rotate_overlay('1')
        self.rev = self.studio.public('1')['revision']

    def test_alert_sources_share_one_read_only_window_and_stable_ids(self):
        from squat_capture.cloud.overlay.live.overlay_signals import recent_alerts
        theme = template()
        self.publisher.apply('1', theme, {'a':'1-coffee'}, self.rev)
        self.redeem('points')
        self.store.receive_event('1', CHEER, 'bits', dict(broadcaster_user_id='1', bits=345, is_anonymous=True))
        self.store.receive_event('1', GIFT, 'gift', dict(broadcaster_user_id='1', total=3, is_anonymous=True))
        with self.store.connection() as db:
            db.execute('BEGIN')
            latest = db.execute('SELECT MAX(created) FROM event_receipts').fetchone()[0]
            before = db.total_changes
            def read(now, uid='1', design=theme):
                return recent_alerts(db, uid, design, 'both', now=now)
            first = read(latest)
            self.assertEqual([s['kind'] for s in first['signals']], ['points', 'bits'])
            self.assertEqual(first['subscriptions'][0]['quantity'], 3)
            self.assertEqual(json.dumps(first), json.dumps(read(latest + 1)))
            for empty in (read(latest + 6), read(latest, '2'), read(latest, design={})):
                self.assertNotIn('signals', empty)
                self.assertNotIn('subscriptions', empty)
            self.assertEqual(db.total_changes, before)
            self.assertTrue(db.in_transaction)

    def test_publication_and_tenant_boundary(self):
        before = self.store.broadcaster_overlay('1')
        values = {'a':'1-coffee', 'b':'1-beans'}
        for invalid in ({'a':'2-coffee'}, {'a':'1-beans', 'b':'1-beans'}, {'missing':'1-beans'}):
            with self.assertRaises((ChallengeConflict, ValueError)):
                self.publisher.apply('1', template(), invalid, self.rev)
        self.assertEqual(before, self.store.broadcaster_overlay('1'))
        self.publisher.apply('1', template(), values, self.rev)
        self.assertTrue(has_points(self.store, '1'))
        self.assertFalse(has_points(self.store, '2'))
        self.assertFalse(self.store.listener('1')['enabled'])
        for key in values.values():
            notice = dict(id='receipt-'+key, broadcaster_user_id='1', reward={'id':key})
            self.assertTrue(self.store.receive_event('1', REDEMPTION, key, notice))
            self.assertFalse(self.store.receive_event('1', REDEMPTION, key, notice))
        snapshot = self.store.overlay(self.url, True, True)
        self.assertNotIn('1-coffee', json.dumps(snapshot))
        self.assertCountEqual([s['slotId'] for s in snapshot['signals']], ['a','b'])
        self.assertEqual(snapshot['owed'],before['owed'])
        self.assertNotIn('signals', self.store.broadcaster_overlay('2'))
        self.assertEqual(self.studio.public('1')['bindings'],values)
        self.assertEqual(self.studio.public('2')['bindings'],{})

    def redeem(self, key, reward='1-coffee', uid='1', message='notice'):
        return self.store.receive_event(uid, REDEMPTION, message, dict(
            id=key, broadcaster_user_id=uid, user_id='727', user_name='Viewer',
            redeemed_at='2026-05-12T12:00:00Z', reward={'id':reward, 'title':'Renamed'}))

    def exercise_state(self):
        history = ActivityHistory(ActivityQueries(self.store.connection)).page('1', '', '', 'all', None)
        boards = LeaderboardRepository(self.store.connection)
        snapshot = self.store.overlay(self.url, True, True)
        snapshot.pop('signals', None)
        return (history, snapshot, self.store.queue('1'),
                [leaderboard(boards, '1', metric, 'all', '', 0) for metric in ('added', 'forgiven')])

    def test_reaction_only_stays_out_of_exercise_and_survives_redelivery(self):
        theme = template()
        theme['template']['rules'][0]['tiers'][0]['action']['props']['picks'] = ['keyboard-warrior']
        self.publisher.apply('1', theme, {'a':'1-coffee'}, self.rev)
        before = self.exercise_state()
        self.assertTrue(self.redeem('one'))
        self.assertEqual(self.exercise_state(), before)
        self.assertEqual(self.store.overlay(self.url, True, True)['signals'][0]['added'], 0)
        self.assertFalse(self.redeem('one', message='other-envelope'))
        self.assertEqual(len(self.store.overlay(self.url, True, True)['signals']), 1)
        self.assertTrue(self.redeem('one', uid='2', reward='2-coffee'))
        self.assertNotIn('signals', self.store.broadcaster_overlay('2'))
        self.assertEqual(self.exercise_state(), before)
        self.store.save_rules('1', dict(self.store.rules('1'), trigger_mode='both',
                                       reward_id='1-coffee', reward_reps=4, reward_enabled=True))
        with self.store.connection() as db:
            db.execute('DELETE FROM studio_redemptions')
        self.assertFalse(self.redeem('one'))
        self.assertEqual(self.exercise_state(), before)
        self.assertNotIn('signals', self.store.overlay(self.url, True, True))

    def test_combined_and_squat_only_use_actual_settlement(self):
        self.store.save_rules('1', dict(self.store.rules('1'), trigger_mode='both', reward_id='1-coffee',
            reward_enabled=True, reward_reps=5, reward_unit=2, reward_daily_limit=2))
        self.assertTrue(self.redeem('first'))
        self.assertNotIn('signals', self.store.overlay(self.url, True, True))
        self.publisher.apply('1', template(), {'a':'1-coffee'}, self.rev)
        self.assertFalse(self.redeem('first'))
        self.assertTrue(self.redeem('second'))
        self.assertFalse(self.redeem('second', message='retry'))
        self.assertTrue(self.redeem('limited'))
        view = self.store.overlay(self.url, True, True)
        self.assertEqual([s['added'] for s in view['signals']], [5, 0])
        self.assertEqual(view['owed'], 5)
        self.assertEqual(self.exercise_state()[0]['total'], 3)
        self.assertTrue(self.exercise_state()[0]['audit']['matches'])

    def test_reward_inventory_and_disabled_rule(self):
        inventory = [dict(id='a1', title='Same', enabled=True), dict(id='b2', title='Same', enabled=True)]
        publisher = Publications(self.studio, lambda uid: inventory)
        theme = template()
        theme['template']['rules'][0]['enabled'] = False
        bindings = {'a':'b2'}
        rev = publisher.apply('1', theme, bindings, self.rev)['revision']
        self.assertFalse(has_points(self.store, '1'))
        self.assertTrue(self.redeem('off', reward='b2'))
        self.assertNotIn('signals', self.store.broadcaster_overlay('1'))
        inventory[1]['title'] = 'Another title'
        theme['template']['rules'][0]['enabled'] = True
        rev = publisher.apply('1', theme, bindings, rev)['revision']
        saved = self.studio.public('1')
        self.assertEqual(saved['bindings'], bindings)
        self.assertEqual(saved['theme']['template']['rules'][0]['tiers'][0]['action']['props']['volume'], 0)
        inventory.pop()
        with self.assertRaises(ChallengeConflict):
            publisher.apply('1', theme, bindings, rev)
        self.assertEqual(self.studio.public('1'), saved)
        publisher.apply('1', theme, {}, rev)
        self.assertFalse(has_points(self.store, '1'))

    def test_defaults_extensible_field_and_strict_validation(self):
        self.assertEqual(AVAILABLE, set(ASSETS))
        doc = template()['template']
        field = dict(kind='range', min=0, max=6, step=2, default=4)
        with patch.dict(ACTIONS['clip']['fields'],testIntensity=field):
            validate_document(doc)
            props = doc['rules'][0]['tiers'][0]['action']['props']
            self.assertEqual((props['volume'],props['opacity'],props['testIntensity']),(0,100,4))
            props.update(testIntensity=0, opacity=0)
            self.publisher.apply('1',dict(DEFAULT_THEME,template=doc),{},self.rev)
            self.assertEqual(self.studio.public('1')['theme']['template'],doc)
            for bad in [dict(opacity=-1),dict(testIntensity=3),dict(opacity=False),
                        dict(picks=['https://example.org']),dict(extra='x'),dict(picks=['stretcher','set-hearts'])]:
                with patch.dict(props, bad), self.assertRaises(ValueError):
                    validate_document(doc)
        with self.assertRaises(ValueError):
            validate_document(dict(doc, schemaVersion=3))

    def test_conflict_and_legacy_snapshot(self):
        self.studio.save('1',dict(DEFAULT_THEME,subVolume=0,mascot=False))
        with self.assertRaises(ChallengeConflict):
            self.publisher.apply('1',template(),{},self.rev)
        rev = self.studio.public('1')['revision']
        self.publisher.apply('1',template(),{},rev)
        with self.assertRaises(ChallengeConflict):
            self.studio.save('1',DEFAULT_THEME)
        with self.assertRaises(ChallengeConflict):
            self.publisher.apply('1',template(),{},rev)
        with self.store.connection() as db:
            db.execute("UPDATE studio SET theme='broken' WHERE user_id='1'")
        backup = self.store.broadcaster_overlay('1')['theme']
        self.assertFalse(backup['mascot'])
        self.assertEqual(backup['subVolume'],0)
        self.assertEqual(self.store.broadcaster_overlay('1')['studio_revision'],1)
        with self.assertRaises(ChallengeConflict):
            self.publisher.apply('1',template(),{},self.studio.public('1')['revision'])

    def test_library_and_entitlements(self):
        theme = dict(template(),palette='midnight')
        rev = self.studio.public('2')['revision']
        with self.assertRaises(ChallengeConflict):
            self.publisher.copy('2',theme)
        with self.assertRaises(ChallengeConflict):
            self.publisher.apply('2',theme,{},rev)
        self.studio.set_beta('1',True)
        key = self.publisher.copy('2',theme)['key']
        self.assertNotIn('theme',self.store.broadcaster_overlay('2'))
        self.assertEqual(self.publisher.library('1'),{'copies':[]})
        with self.assertRaises(ValueError):
            self.publisher.remove('1',key)
        self.publisher.apply('2',theme,{},rev)
        self.studio.set_beta('1',False)
        self.assertEqual(self.store.broadcaster_overlay('2')['theme']['palette'],'classic')
        self.assertEqual(self.publisher.library('2')['copies'][0]['theme']['palette'],'midnight')
        self.publisher.remove('2',key)

    def test_paid_signals_use_authoritative_receipts(self):
        baseline = deepcopy(self.store.rules('1'))
        self.publisher.apply('1',template(),{},self.rev)
        self.assertEqual(self.store.rules('1'),baseline)
        self.store.receive_event('1',CHEER,'bits',dict(broadcaster_user_id='1',bits=345,is_anonymous=True))
        self.store.receive_event('1',GIFT,'gift',dict(broadcaster_user_id='1',total=3,is_anonymous=True))
        result = self.store.overlay(self.url,True,True)
        self.assertEqual(result['signals'][0]['quantity'],345)
        self.assertEqual(result['subscriptions'][0]['quantity'],3)
        self.assertEqual(result['signals'][0]['added'] + result['subscriptions'][0]['added'],result['owed'])
