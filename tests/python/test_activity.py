"""The activity list must explain receipts without becoming a second counter."""
import tempfile
import unittest
from datetime import datetime
from pathlib import Path

try:
    from cryptography.fernet import Fernet
except ImportError:
    Fernet = None
if Fernet:
    from squat_capture.cloud.activity import ActivityHistory
    from squat_capture.cloud.store import Store
    from squat_capture.cloud.events import REDEMPTION, GIFT, SUBSCRIPTION, RESUBSCRIPTION, CHEER


@unittest.skipUnless(Fernet, 'Install requirements-cloud.txt')
class ActivityTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.store = Store(Path(tmp.name) / 'test.db', Fernet.generate_key())
        self.store.login(dict(user_id='11',login='channel'), {})
        self.rules = dict(self.store.rules('11'), trigger_mode='both', reward_id='plus',
                          reward_reps=2, fries_reward_id='minus', fries_reps=3,
                          reward_daily_limit=1, gift_reps=3, bits_unit=500, bits_reps=10,
                          bonuses=[dict(kind='gift', unit=5, reps=3, enabled=True)])
        self.store.save_rules('11', self.rules)

    def read(self, **args):
        return ActivityHistory(self.store).page('11', **dict(
            dict(month='', viewer='', filter_by='all', before=None), **args))

    def event(self, kind, key, **fields):
        return self.store.receive_event('11',kind,key,dict(broadcaster_user_id='11',**fields))

    def test_gifts_duplicates_and_saved_rules(self):
        for _ in range(2):
            self.event(GIFT,'gift',user_name='Cat', total=5)
        self.event(SUBSCRIPTION,'received',user_name='Kitten',is_gift=True)
        self.event(CHEER,'bits',bits=10,is_anonymous=True,user_name='hidden')
        self.store.save_rules('11',dict(self.rules,gift_reps=6,bonuses=[]))
        self.assertEqual(self.store.profile('11')['owed'],18)
        added = self.read(filter_by='added')['entries']
        self.assertEqual(len(added),1)
        self.assertEqual((added[0]['amount'],added[0]['event']),(18,'5 gift subs'))
        self.assertIn('Every 1 → +3',added[0]['reason'])
        self.assertIn('Every 5 → +3 bonus',added[0]['reason'])
        skipped = self.read(filter_by='skipped')['entries']
        self.assertEqual(skipped[0]['viewer'],'Anonymous')
        self.assertIn('Below threshold',skipped[0]['reason'])
        self.assertIn('gift sender',skipped[1]['reason'])
        self.store.delete_account('11')
        with self.store.connection() as db:
            self.assertEqual(db.execute('SELECT count(*) FROM event_activity').fetchone()[0],0)

    def test_avatar_lookup_uses_receipt_ids_and_skips_anonymous_events(self):
        self.event(GIFT,'gift',user_id='55',user_name='Cat',total=5)
        self.event(CHEER,'cheer',user_id='55',user_name='Cat',bits=100)
        self.event(CHEER,'anon',user_id='22',user_name='hidden',bits=500,is_anonymous=True)
        self.event(REDEMPTION,'fries',id='order',user_id='42',user_name='FriesFan',
                   redeemed_at='2026-12-15T08:00:00Z',reward=dict(id='minus',title='Treat'))
        def avatars(uid,ids):
            self.assertEqual((uid,ids),('11',{'55','42'}))
            return {'55':'https://static-cdn.jtvnw.net/avatar.png'}
        rows = ActivityHistory(self.store,avatars).page('11','','','all',None)['entries']
        self.assertEqual(rows[0]['reward_kind'],'fries')
        self.assertNotIn('avatar',rows[1])
        self.assertTrue(rows[1]['anonymous'])
        self.assertIsNone(rows[1]['viewer_ref'])
        self.assertEqual(rows[2]['avatar'],rows[3]['avatar'])
        self.assertEqual(rows[3]['quantity'],'5')
        self.assertTrue(all('twitch_id' not in row for row in rows))

    def test_viewer_filter_follows_twitch_id_across_names_and_is_channel_local(self):
        self.event(SUBSCRIPTION,'sub',user_id='55',user_name='OldName',is_gift=False)
        self.event(GIFT,'gift',user_id='55',user_name='NewName',total=5)
        self.event(CHEER,'other',user_id='56',user_name='NewName',bits=500)
        self.event(GIFT,'anon',user_id='55',user_name='NewName',total=2,is_anonymous=True)
        self.event(REDEMPTION,'reward',id='r',user_id='55',user_name='NewName',
                   redeemed_at='2026-12-15T08:00:00Z',reward=dict(id='plus'))
        rows = self.read()['entries']
        ref = rows[0]['viewer_ref']
        self.assertTrue(ref)
        self.assertTrue(rows[1]['anonymous'])
        self.assertIsNone(rows[1]['viewer_ref'])
        self.assertNotEqual(ref,rows[2]['viewer_ref'])
        self.assertEqual([r['viewer'] for r in self.read(viewer_ref=ref)['entries']],
                         ['NewName','NewName','OldName'])
        self.assertEqual(len(self.read(viewer_ref=ref,filter_by='subs')['entries']),1)
        self.store.login(dict(user_id='22',login='other'), {})
        self.store.receive_event('22',GIFT,'gift',dict(broadcaster_user_id='22',user_id='55',user_name='NewName',total=1))
        self.assertEqual(ActivityHistory(self.store).page('22','','','all',None,viewer_ref=ref)['entries'],[])
        with self.assertRaises(ValueError):
            self.read(viewer_ref='bad')

    def test_viewer_history_paginates_without_matching_longer_names(self):
        for i in range(16):
            self.event(CHEER,str(i),user_name='Cat',bits=10)
        self.event(CHEER,'other',user_name='CatFan',bits=20)
        ref = self.read()['entries'][1]['viewer_ref']
        page = self.read(viewer_ref=ref)
        self.assertEqual(len(page['entries']),15)
        self.assertIsNotNone(page['before'])
        last = self.read(viewer_ref=ref,before=page['before'])
        self.assertEqual([r['viewer'] for r in last['entries']],['Cat'])

    def test_limit_fries_and_viewer_names_survive_another_alert(self):
        self.store.set_owed('11',2)
        for i in range(3):
            self.event(REDEMPTION,str(i),id=str(i),user_name='Cat' if i<2 else 'Mouse',
                       user_id='9' if i<2 else '4',redeemed_at='2026-12-15T08:00:00Z',
                       reward=dict(id='plus' if i==1 else 'minus',title='Squats' if i==1 else 'Fries'))
        rows = self.read(viewer='cAT')['entries']
        self.assertEqual([(r['event'],r['amount']) for r in rows],[('Squats',0),('Fries',-2)])
        self.assertIn('daily limit',rows[0]['reason'])
        self.assertIn('Limited to',rows[1]['reason'])
        self.assertEqual(self.read(filter_by='forgiven')['entries'][0]['viewer'],'Cat')
        self.assertEqual(self.read(viewer='Mouse')['entries'][0]['reason'],'No squats owed')
        self.assertEqual(self.store.profile('11')['owed'],0)

    def test_tip_receipts_and_disabled_rules(self):
        from squat_capture.cloud.donations import Donations
        tips = Donations(self.store)
        _, config = tips.read('11', 'streamlabs')
        tips.save('11', 'streamlabs', dict(config, enabled=True, token='private-test', clear_token=False))
        revision, _ = tips.read('11', 'streamlabs')
        tips.receive('11', 'streamlabs', revision, 'tip', '1.99', 'USD', viewer='Cat')
        self.store.save_rules('11', dict(self.rules, trigger_mode='points'))
        self.event(GIFT, 'gift', user_name='Kitten', total=1)
        gift, tip = self.read()['entries']
        self.assertEqual(gift['reason'], 'Paid support disabled')
        self.assertEqual((tip['viewer'], tip['amount']), ('Cat', 2))
        self.event(CHEER,'same-name',user_id='55',user_name='Cat',bits=500)
        self.assertEqual(self.read(viewer_ref=tip['viewer_ref'])['entries'],[tip])
        self.assertIn('1.99 USD', tip['event'])
        self.assertIn('Every 1 USD → +2', tip['reason'])
        self.assertNotIn('private-test', str(tip))

    def test_subscription_pair_and_batch(self):
        self.store.save_rules('11',dict(self.rules,sub_unit=2))
        fields = dict(user_id='4',tier='1000',user_name='Sam')
        self.event(SUBSCRIPTION,'sub',is_gift=False,**fields)
        self.event(RESUBSCRIPTION,'resub',cumulative_months=3,**fields)
        rows = self.read()['entries']
        self.assertIn('matching subscription',rows[0]['reason'])
        self.assertIn('1 / 2',rows[1]['reason'])
        self.assertEqual(sum(r['amount'] for r in rows),0)

    def test_legacy_pagination_time_zone_and_missing_data(self):
        at = datetime.fromisoformat('2027-01-01T07:59:59+00:00').timestamp()
        with self.store.connection() as db:
            db.execute("INSERT INTO broadcaster_rep_limits(user_id,rep_limit,timezone) VALUES('11',100,'America/Los_Angeles')")
            for i in range(34):
                self.store.insert_event_receipt(db,'11',str(i),REDEMPTION,0,at)
            self.store.insert_event_receipt(db,'11','old','manual-prime-sub',5,at+1)
            self.store.record_support_viewer(db,'11','old','Legacy')
        self.assertEqual(self.read(filter_by='manual')['entries'][0]['viewer'],'Legacy')
        entries = []
        cursor = None
        for i in range(3):
            page = self.read(month='2026-12',before=cursor)
            entries.extend(page['entries'])
            cursor = page['before']
        self.assertIsNone(cursor)
        self.assertEqual(len(set(r['id'] for r in entries)),34)
        self.assertTrue(all(r['viewer'] is None and r['reason']=='Reason not recorded' for r in entries))

    def test_multiple_actions_and_results_are_grouped_before_pagination(self):
        self.event(GIFT,'gift',user_name='Cat',total=5)
        self.event(SUBSCRIPTION,'sub',user_name='Cat',is_gift=False)
        self.event(CHEER,'bits',user_name='Cat',bits=500)
        self.event(CHEER,'other',user_name='Dog',bits=500)
        for i in range(16):
            self.event(CHEER,str(i),user_name='Cat',bits=10)
        with self.store.connection() as db:
            self.store.insert_event_receipt(db,'11','manual','manual-prime-sub',5,1)
        def matches(*keys):
            return self.read(viewer='Cat',filter_by=list(keys))['entries']
        self.assertEqual([r['source'] for r in matches('bits','gifts','added')],[CHEER,GIFT])
        self.assertEqual(len(matches('bits','added','skipped')),15)
        self.assertEqual(len(matches('added','forgiven')),3)
        self.assertEqual(matches('gifts','skipped'),[])
        self.assertEqual(len(self.read(filter_by=['manual','gifts'])['entries']),2)
        for invalid in ([],['all','subs'],['added',{}],['bogus'],None,{'bits':True}):
            with self.assertRaises(ValueError):
                self.read(filter_by=invalid)

    def test_calendar_uses_all_matching_receipts_in_channel_time(self):
        midnight = datetime.fromisoformat('2027-01-01T08:00:00+00:00').timestamp()
        with self.store.connection() as db:
            db.execute("INSERT INTO broadcaster_rep_limits(user_id,rep_limit,timezone) VALUES('11',100,'America/Los_Angeles')")
            for i in range(19):
                at = midnight - (86401 if i == 0 else 1) if i < 18 else midnight
                self.store.insert_event_receipt(db,'11',str(i),GIFT if i == 0 else CHEER,0,at)
                self.store.record_support_viewer(db,'11',str(i),'Alice' if i == 0 else 'Bob',str(min(i,1)+1))
        self.assertEqual(self.read(calendar_year=2026)['days'],['2026-12-30','2026-12-31'])
        self.assertEqual(self.read(calendar_year=2027)['days'],['2027-01-01'])
        self.assertEqual(self.read(calendar_year=2026,filter_by=['gifts','skipped'])['days'],['2026-12-30'])
        ref = self.read(viewer='Alice')['entries'][0]['viewer_ref']
        self.assertEqual(self.read(calendar_year=2026,viewer_ref=ref)['days'],['2026-12-30'])
        self.assertEqual(self.read(calendar_year=2026,viewer='Bob',filter_by='added')['days'],[])
        for invalid in (1999,2100,True,'2026',[]):
            with self.assertRaises(ValueError):
                self.read(calendar_year=invalid)

    def test_local_day_filter_and_event_types(self):
        # The Los Angeles spring transition is a 23-hour day.
        start = datetime.fromisoformat('2026-03-08T08:00:00+00:00').timestamp()
        end = start + 23 * 3600
        with self.store.connection() as db:
            db.execute("INSERT INTO broadcaster_rep_limits(user_id,rep_limit,timezone) VALUES('11',100,'America/Los_Angeles')")
            for i, (at, kind) in enumerate([(start-1,GIFT),(start,GIFT),(end-1,CHEER),(end,GIFT)]):
                self.store.insert_event_receipt(db,'11',str(i),kind,5,at)
                self.store.record_support_viewer(db,'11',str(i),'Alice')
        rows = self.read(day='2026-03-08', viewer='@ali')['entries']
        self.assertEqual([r['source'] for r in rows], [CHEER,GIFT])
        self.assertEqual(len(self.read(day='2026-03-08',filter_by='gifts')['entries']),1)
        self.assertEqual(len(self.read(filter_by='gifts')['entries']),3)
        self.assertEqual(self.read(filter_by='points')['entries'],[])
        with self.assertRaises(ValueError):
            self.read(day='2026-02-29')
        with self.assertRaises(ValueError):
            self.read(day='2026-03-08',month='2026-03')
