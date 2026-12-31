"""All balances and accounts in this file belong to a disposable database."""
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from cryptography.fernet import Fernet
from squat_capture.cloud.challenges import Challenges
from squat_capture.cloud.community import Community, CommunityConflict
from squat_capture.cloud.play_service import PlayService
from squat_capture.cloud.settings import Settings
from squat_capture.cloud.store import Store


class PlayTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.store = Store(Path(tmp.name)/'local.db', Fernet.generate_key())
        Challenges(self.store)
        self.now = 1800000000
        self.host, self.a, self.b, self.other = [
            self.store.session(self.store.login(dict(user_id=uid,login='local'+uid),
                                                {'access_token':'fixture'}, role=role))
            for uid,role in [('11','admin'),('22','viewer'),('33','viewer'),('44','admin')]]
        self.game = Community(self.store,'11',clock=lambda:self.now)
        self.play = self.game.play = PlayService(self.game)
        self.before = self.store.profile('11')

    def tearDown(self):
        self.assertEqual(self.store.profile('11'),self.before)

    def act(self,actor,action,subject='',key=None,round_id=1):
        return self.play.command(actor, action=action,subject=subject,request_id=key or uuid4().hex,round_id=round_id)

    def reps(self,n,invite_id=None):
        run = self.game.start('22')
        self.game.calibrate('22',run['id'],165,95,3000)
        self.now += n
        args = ('22',run['id'],run['seq']+1,run['accepted']+n,run['elapsed_ms']+n*1000)
        self.game.progress(*args,invite_id=invite_id)
        return args

    def test_public_catalog_and_reviewed_price(self):
        public = self.play.catalog()
        self.assertEqual(set(public), {'round','paused','help_only','rewards'})
        self.assertTrue(public['rewards'])
        with self.store.connection() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM play_members').fetchone()[0],0)
        self.reps(6)
        price = self.play.rewards['add'].price
        args = dict(action='redeem',subject='add',request_id='review',round_id=1)
        with self.assertRaises(CommunityConflict):
            self.play.command(self.a,**args,expected_price=price-1)
        self.assertEqual(self.play.read(self.a)['coins'],6)
        for _ in range(2):
            self.play.command(self.a,**args,expected_price=price)
        self.assertEqual(self.play.read(self.a)['coins'],6-price)

    def invite(self):
        self.act(self.a,'join')
        handle = self.play.read(self.host)['roster'][0]['handle']
        return self.act(self.host,'invite',handle)['invite']

    def test_replay_and_restart(self):
        args = self.reps(5)
        self.game.progress(*args)
        receipt = self.act(self.a,'redeem','add','test')
        self.play = self.game.play = PlayService(self.game)
        self.assertEqual(self.act(self.a,'redeem','add','test'),receipt)
        with self.assertRaises(CommunityConflict):
            self.act(self.a,'redeem','feed','test')
        state = self.play.read(self.a)
        self.assertEqual((state['coins'],state['balance'],state['earned']),(0,1,5))
        self.assertEqual(len(state['history']['entries']),2)
        self.assertEqual(self.play.read(self.b)['history']['entries'],[])
        self.assertNotIn('roster',state)
        self.assertNotIn('coins',self.play.read(self.host))

    def test_racing_spends(self):
        self.reps(5)
        def spend(_):
            try:
                self.act(self.a,'redeem','add')
                return 1
            except CommunityConflict:
                return 0
        with ThreadPoolExecutor(4) as pool:
            self.assertEqual(sum(pool.map(spend,range(4))),1)
        self.assertEqual(self.play.read(self.a)['coins'],0)

    def test_rollback(self):
        with patch.object(self.play,'contribution',side_effect=RuntimeError):
            with self.assertRaises(RuntimeError):
                self.reps(5)
        self.assertEqual(self.game.viewer('22')['today'],0)
        self.assertEqual(self.play.read(self.a)['coins'],0)
        self.reps(5)

    def test_accept_progress_revoke_and_offset(self):
        invite = self.invite()
        self.act(self.a,'accept',invite)
        self.reps(5,invite)
        self.assertEqual(self.play.read(self.a)['invite']['status'],'cleared')
        self.act(self.a,'redeem','add')
        item = self.game.admin('11')['contributions'][0]
        for _ in range(2):
            self.game.revoke('11',item['id'])
        state = self.play.read(self.a)
        self.assertEqual((state['coins'],state['earned'],state['invite']['status']),(-5,0,'revoked'))
        self.reps(6)
        self.assertEqual(self.play.read(self.a)['coins'],1)

    def test_permissions_reflect_and_new_round(self):
        invite = self.invite()
        with self.assertRaises(PermissionError):
            self.play.read(self.other)
        for actor,action in [(self.a,'pause'),(self.host,'join'),(self.other,'round')]:
            with self.assertRaises(PermissionError):
                self.act(actor,action)
        with self.assertRaises(CommunityConflict):
            self.act(self.b,'accept',invite)
        self.act(self.host,'help')
        with self.assertRaises(CommunityConflict):
            self.act(self.a,'reflect',invite)
        self.act(self.host,'both')
        self.act(self.a,'reflect',invite)
        with self.assertRaises(CommunityConflict):
            self.act(self.a,'reflect',invite)
        self.assertEqual(self.play.read(self.host)['balance'],self.play.rules.target)
        self.act(self.host,'round')
        self.assertFalse(self.play.read(self.a)['joined'])
        self.assertEqual(self.play.read(self.host)['energy'],0)
        with self.assertRaises(CommunityConflict):
            self.act(self.a,'join')

    def test_reserve_expire_cooldown_and_pause(self):
        invite = self.invite()
        self.act(self.b,'join')
        handles = self.play.read(self.host)['roster']
        self.assertEqual(self.play.read(self.host)['energy'],0)
        with self.assertRaises(CommunityConflict):
            self.act(self.host,'invite',handles[1]['handle'])
        self.now += self.play.rules.invite_seconds
        self.assertEqual(self.play.read(self.a)['invite']['status'],'expired')
        with self.assertRaises(CommunityConflict):
            self.act(self.a,'accept',invite)
        with self.assertRaises(CommunityConflict):
            self.act(self.host,'invite',handles[0]['handle'])
        self.act(self.host,'invite',handles[1]['handle'])
        self.act(self.host,'pause')
        self.assertEqual(self.play.read(self.b)['invite']['status'],'cancelled')
        self.reps(3)
        self.assertEqual(self.play.read(self.a)['coins'],0)
        self.act(self.a,'leave')
        self.act(self.host,'resume')
        self.assertEqual(len(self.play.read(self.host)['roster']),1)

    def test_daily_cap_history_and_erasure(self):
        for _ in range(21):
            self.reps(1)
        self.reps(14)
        state = self.play.read(self.a)
        self.assertEqual(state['coins'],self.play.rules.daily)
        self.assertEqual(len(state['history']['entries']),20)
        self.assertEqual(len(self.play.read(self.a,state['history']['before'])['history']['entries']),2)
        self.now += 86400
        self.assertEqual(self.play.read(self.a)['earned'],0)
        self.act(self.a,'redeem','keys')
        self.invite()
        self.store.delete_viewer_data('22','11')
        self.assertEqual(self.play.read(self.host)['roster'],[])
        with self.store.connection() as db:
            for table in ('play_members','play_invites','play_ledger'):
                self.assertEqual(db.execute('SELECT COUNT(*) FROM '+table).fetchone()[0],0)
            self.assertFalse(db.execute("SELECT 1 FROM play_requests WHERE actor='22'").fetchone())

    def test_channel_boundary_and_feature_gate(self):
        with self.assertRaises(ValueError):
            Settings('https://example.org','x','x','x','x',community_owner_id='11',community_play=True)
        self.reps(6)
        self.invite()
        other = PlayService(Community(self.store,'44'))
        self.assertEqual(other.read(self.a)['coins'],0)
        self.assertEqual(other.read(self.other)['roster'],[])
        with self.assertRaises(PermissionError):
            other.read(self.host)
        with self.assertRaises(CommunityConflict):
            self.act(self.a,'redeem','feed')

    def test_prior_reps_do_not_advance_a_new_invite(self):
        invite = self.invite()
        self.act(self.a,'accept',invite)
        self.reps(3,'expired')
        args = self.reps(2)
        self.game.progress(*args,invite_id=invite)
        self.assertEqual(self.play.read(self.a)['invite']['progress'],0)
        with self.assertRaises(CommunityConflict):
            self.act(self.a,'redeem','add')
        self.reps(2,invite)
        self.assertEqual(self.play.read(self.a)['invite']['progress'],2)
        self.act(self.a,'leave')
        self.reps(1,invite)
        self.assertEqual(self.play.read(self.a)['invite']['progress'],2)

    def test_two_volunteers_with_earned_host_energy(self):
        first = self.invite()
        self.act(self.b,'join')
        with self.store.connection() as db:
            db.execute("INSERT INTO broadcaster_rep_log(user_id,recorded,reps) VALUES('11',?,?)",
                       (self.now+1,self.play.rules.cost))
        self.now += 2
        second = self.act(self.host,'invite',self.play.read(self.host)['roster'][1]['handle'])['invite']
        self.act(self.b,'skip',second)
        self.assertEqual(self.play.read(self.host)['energy'],self.play.rules.cost)
        self.act(self.host,'cancel',first)
        self.assertEqual(self.play.read(self.host)['energy'],self.play.rules.cost*2)
        self.assertEqual(self.play.read(self.a)['invite']['status'],'cancelled')
        self.assertEqual(self.play.read(self.b)['invite']['status'],'skipped')
