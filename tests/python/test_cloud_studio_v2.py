import json
import tempfile
import unittest
from copy import deepcopy
from pathlib import Path
from unittest.mock import patch

from cryptography.fernet import Fernet

from squat_capture.cloud.events import CHEER, GIFT, REDEMPTION
from squat_capture.cloud.overlay_design import DEFAULT_THEME
from squat_capture.cloud.overlay_studio import OverlayStudio, ProAccess
from squat_capture.cloud.rep_rules import ChallengeConflict
from squat_capture.cloud.store import Store
from squat_capture.cloud.studio_publication import Publications
from squat_capture.cloud.studio_schema import ACTIONS, AVAILABLE, ASSETS, validate_document
from squat_capture.cloud.subscriptions import has_points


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
