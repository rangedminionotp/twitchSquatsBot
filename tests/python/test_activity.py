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
    from squat_capture.cloud.reports.recap.year_in_review import year_in_review
    from squat_capture.cloud.reports.activity.activity import ActivityHistory
    from squat_capture.cloud.reports.activity.activity_queries import ActivityQueries
    from squat_capture.cloud.reports.leaderboard.leaderboard import leaderboard
    from squat_capture.cloud.reports.leaderboard.leaderboard_repository import LeaderboardRepository
    from squat_capture.cloud.live.challenges.challenges import Challenges
    from squat_capture.cloud.store import Store
    from squat_capture.cloud.integrations.twitch.eventsub.events import REDEMPTION, GIFT, SUBSCRIPTION, RESUBSCRIPTION, CHEER


@unittest.skipUnless(Fernet, 'Install requirements-cloud.txt')
class ActivityTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.key = Fernet.generate_key()
        self.store = Store(Path(tmp.name) / 'test.db', self.key)
        self.boards = LeaderboardRepository(self.store.connection)
        self.queries = ActivityQueries(self.store.connection)
        self.store.login(dict(user_id='11',login='channel'), {})
        self.rules = dict(self.store.rules('11'), trigger_mode='both', reward_id='plus',
                          reward_reps=2, fries_reward_id='minus', fries_reps=3,
                          reward_daily_limit=1, gift_reps=3, bits_unit=500, bits_reps=10,
                          bonuses=[dict(kind='gift', unit=5, reps=3, enabled=True)])
        self.store.save_rules('11', self.rules)

    def read(self, **args):
        return ActivityHistory(self.queries).page('11', **dict(
            dict(month='', viewer='', filter_by='all', before=None), **args))

    def event(self, kind, key, **fields):
        return self.store.receive_event('11',kind,key,dict(broadcaster_user_id='11',**fields))

    def test_supporter_rankings_separate_actual_changes_and_link_to_receipts(self):
        self.store.save_rules('11', dict(self.rules, reward_reps=1))
        self.event(REDEMPTION,'add',id='a',user_id='41',user_name='Tiny',
                   redeemed_at='2026-12-15T08:00:00Z',reward=dict(id='plus'))
        for i in range(2):
            self.event(REDEMPTION,str(i),id=str(i),user_name='Cat',user_id='42',
                       redeemed_at='2026-12-15T08:00:00Z',reward=dict(id='minus'))
        self.event(GIFT,'gift',user_id='42',user_name='Cat',total=5)
        self.event(CHEER,'anon',user_id='43',user_name='secret',is_anonymous=True,bits=500)
        self.event(CHEER,'ignored',user_id='44',user_name='Zero',bits=100)
        balance = self.store.profile('11')['owed']
        profiles = []
        def avatars(uid, ids):
            profiles.append(ids)
            return {'41':'tiny.png'}
        added = leaderboard(self.boards,'11','added','all','',0,avatars=avatars)
        self.assertEqual(profiles,[{'41','42'}])
        self.assertEqual([(p['viewer'],p['added']) for p in added['leaders']],
                         [('Cat',18),('Anonymous',10),('Tiny',1)])
        self.assertEqual(added['leaders'][2]['avatar'],'tiny.png')
        self.assertNotIn('secret',str(added))
        for person in added['leaders']:
            rows = self.read(viewer_ref=person['viewer_ref'],filter_by='added')['entries']
            self.assertEqual(sum(r['amount'] for r in rows),person['added'])
        saved, = leaderboard(self.boards,'11','forgiven','all','',0)['leaders']
        self.assertEqual((saved['viewer_ref'],saved['forgiven']),(added['leaders'][0]['viewer_ref'],1))
        self.assertEqual(self.store.profile('11')['owed'],balance)

    def test_leaderboard_rank_preserved_for_search_and_pagination(self):
        for i in range(27):
            self.event(GIFT,str(i),user_id=str(i+100),user_name=f'Cat{i:02}',total=1)
        self.event(GIFT,'renamed',user_id='100',user_name='Renamed',total=1)
        first = leaderboard(self.boards,'11','added','all','',0)
        second = leaderboard(self.boards,'11','added','all','',len(first['leaders']))
        self.assertEqual((first['total'],len(second['leaders'])),(27,2))
        self.assertEqual(first['leaders'][-1]['rank'],2)
        self.assertEqual([(r['viewer'],r['rank']) for r in second['leaders']],[('Cat25',2),('Cat26',2)])
        self.assertEqual(leaderboard(self.boards,'11','added','all','@cat26',0)['leaders'],second['leaders'][1:])
        renamed, = leaderboard(self.boards,'11','added','all','Cat00',0)['leaders']
        self.assertEqual((renamed['viewer'],renamed['added']),('Renamed',6))
        shared = leaderboard(self.boards,'11','added','all','',25,public=True)
        self.assertEqual(shared['summary'],dict(supporters=27,squats=84))
        found = leaderboard(self.boards,'11','added','all','Cat26',0,public=True)
        self.assertEqual(found['summary'],shared['summary'])
        self.assertEqual(found['leaders'],shared['leaders'][1:])
        self.assertEqual(found['leaders'][0]['breakdown'],[dict(kind='gift',quantity=1,squats=3,bonus=0)])
        self.assertNotIn('viewer_ref',found['leaders'][0])
        self.assertNotEqual(found['leaders'][0]['key'],second['leaders'][1]['viewer_ref'])

    def test_public_breakdowns_use_settled_quantities_and_original_bonus(self):
        viewer = dict(user_id='12345678',user_name='Cat')
        self.event(GIFT,'first',total=5,**viewer)
        self.store.save_rules('11',dict(self.rules,gift_reps=5,bonuses=[]))
        self.event(GIFT,'second',total=2,**viewer)
        self.event(CHEER,'small',bits=1,**viewer)
        self.event(CHEER,'large',bits=500,**viewer)
        self.event(SUBSCRIPTION,'sub',is_gift=False,**viewer)
        self.event(REDEMPTION,'add',id='a',reward=dict(id='plus'),redeemed_at='2026-12-15T08:00:00Z',**viewer)
        self.event(REDEMPTION,'feed',id='b',reward=dict(id='minus'),redeemed_at='2026-12-16T08:00:00Z',**viewer)
        self.event(REDEMPTION,'limit',id='c',reward=dict(id='minus'),redeemed_at='2026-12-16T08:01:00Z',**viewer)
        before = self.store.profile('11')['owed']
        person, = leaderboard(self.boards,'11','added','all','',0,public=True)['leaders']
        self.assertEqual(person['breakdown'], [
            dict(kind='gift',quantity=7,squats=28,bonus=3),
            dict(kind='sub',quantity=1,squats=self.rules['sub_reps'],bonus=0),
            dict(kind='bits',quantity=500,squats=10,bonus=0),
            dict(kind='points',quantity=1,squats=2,bonus=0)])
        self.assertEqual(sum(row['squats'] for row in person['breakdown']),person['added'])
        feeder, = leaderboard(self.boards,'11','forgiven','all','',0,public=True)['leaders']
        self.assertEqual(feeder['breakdown'],[dict(kind='fries',quantity=1,squats=3,bonus=0)])
        self.assertEqual(self.store.profile('11')['owed'],before)

    def test_public_bonus_is_part_of_the_total_and_not_recomputed_across_events(self):
        self.store.save_rules('11',dict(self.rules,bits_bundle_reps=0,
            bonuses=[dict(kind='bits',unit=1000,reps=10,enabled=True)]))
        for i,bits in enumerate([500,500,1000]):
            self.event(CHEER,str(i),user_id='77',user_name='Cat',bits=bits)
        self.store.save_rules('11',dict(self.rules,bits_reps=1,bonuses=[]))
        def breakdown():
            cat, = leaderboard(self.boards,'11','added','all','',0,public=True)['leaders']
            self.assertEqual(cat['added'],50)
            return cat['breakdown']
        self.assertEqual(breakdown(),[dict(kind='bits',quantity=2000,squats=50,bonus=10)])
        with self.store.connection() as db:
            db.execute("UPDATE activity_ledger SET facts=NULL WHERE user_id='11'")
        self.assertEqual(breakdown(),[dict(kind='bits',quantity=2000,squats=50,bonus=10)])
        with self.store.connection() as db:
            db.execute("UPDATE event_activity SET explanation='Every 500 → +1 · Every 1000 → +10 bonus'")
        self.assertEqual(breakdown(),[dict(kind='bits',quantity=2000,squats=50,bonus=0)])

    def test_public_breakdowns_limit_dates_and_hide_unknown_quantities_and_tip_values(self):
        with self.store.connection() as db:
            for i,(kind,amount,quantity,year) in enumerate([
                    (GIFT,5,None,2026),(GIFT,10,2,2026),(GIFT,50,10,2025),
                    ('streamlabs',3,42,2026),(REDEMPTION,-1,None,2026),(REDEMPTION,-2,None,2026)]):
                ts = datetime.fromisoformat(f'{year}-06-01T00:00:00+00:00').timestamp()
                self.store.insert_event_receipt(db,'11',str(i),kind,amount,ts)
                self.store.record_support_viewer(db,'11',str(i),'Cat','99')
                if quantity:
                    self.store.record_support_quantity(db,'11',str(i),quantity,'USD' if kind=='streamlabs' else None)
        gift,tip = leaderboard(self.boards,'11','added',2026,'',0,public=True)['leaders']
        self.assertEqual(gift['breakdown'],[dict(kind='gift',quantity=None,squats=15,bonus=0)])
        self.assertEqual(tip['breakdown'],[dict(kind='tip',quantity=1,squats=3,bonus=0)])
        feeder, = leaderboard(self.boards,'11','forgiven',2026,'',0,public=True)['leaders']
        self.assertEqual(feeder['breakdown'],[dict(kind='fries',quantity=2,squats=3,bonus=0)])

    def test_ties_share_rank_and_sort_by_display_name_on_both_boards(self):
        with self.store.connection() as db:
            for i, (name, amount) in enumerate([('Zoe',5),('Beta',5),('alpha',5),('Ace',4)]):
                for sign in (1,-1):
                    key = f'{sign}:{i}'
                    self.store.insert_event_receipt(db,'11',key,GIFT if sign==1 else REDEMPTION,sign*amount,i+1)
                    self.store.record_support_viewer(db,'11',key,name,str(100+i))
        for metric in ('added','forgiven'):
            for public in (True,False):
                with self.subTest(metric=metric,public=public):
                    board = leaderboard(self.boards,'11',metric,'all','',0,public=public)
                    self.assertEqual([(p['viewer'],p['rank']) for p in board['leaders']],
                                     [('alpha',1),('Beta',1),('Zoe',1),('Ace',4)])
                    filtered = leaderboard(self.boards,'11',metric,'all','Ace',0,public=public)
                    self.assertEqual(filtered['leaders'],board['leaders'][3:])
                    if public:
                        self.assertEqual(filtered['summary'],dict(supporters=4,squats=19))
                        self.assertEqual(filtered['total'],1)

    def test_sets_group_resumed_reps_and_split_automatic_sets(self):
        now = datetime.fromisoformat('2026-12-15T12:00:00+00:00').timestamp()
        sets = Challenges(self.store, lambda: now)
        sets.daily.save('11', 22, 'UTC')
        run = sets.start('11', 'start', 10, True)['id']
        lease = sets.claim('11', run, 'page')['lease']
        self.assertEqual(self.read()['entries'], [])
        sets.progress('11', run, lease, 4)
        sets.progress('11', run, lease, 4)
        sets.pause('11', run)
        row, = self.read()['entries']
        self.assertEqual((row['status'],row['reps'],row['target']), ('paused',4,10))
        sets.start('11', 'resume', 10)
        lease = sets.claim('11', run, 'page')['lease']
        now += 1
        new = sets.progress('11', run, lease, 10)['next_run']['id']
        now += 1
        sets.progress('11', new, lease, 3)
        sets.end_free('11', new)
        profile = self.store.profile('11')
        page = self.read(day='2026-12-15')
        self.assertEqual(page['workout'], dict(sets=2, reps=13, ungrouped=False))
        self.assertEqual([(r['number'], r['status'], r['reps']) for r in page['entries']],
                         [(2,'stopped',3),(1,'completed',10)])
        self.assertEqual([r['target'] for r in page['entries']], [10,10])
        self.assertEqual(page['entries'][1]['id'],row['id'])
        self.assertNotIn(run,str(page))
        self.assertNotIn(lease,str(page))
        self.assertEqual(self.read(calendar_year=2026)['days'],['2026-12-15'])
        self.assertEqual(self.read(filter_by='sets',month='2026-12')['entries'],page['entries'])
        self.assertEqual(self.read(filter_by='forgiven')['entries'],[])
        self.assertEqual(self.read(viewer='channel')['entries'],[])
        self.assertEqual(self.store.profile('11'),profile)
        self.assertEqual(year_in_review(self.store.connection, '11',2026)['daily'],{'2026-12-15':13})
        self.store.login(dict(user_id='22',login='other'), {})
        self.assertEqual(ActivityHistory(self.queries).page('22','','','all',None)['entries'],[])
        self.store.delete_account('11')
        with self.store.connection() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM broadcaster_rep_log').fetchone()[0],0)

    def test_history_counts_reps_not_reports_and_keeps_each_sets_final_target(self):
        now = datetime.fromisoformat('2026-12-17T12:00:00+00:00').timestamp()
        sets = Challenges(self.store, lambda: now)
        for key, target, counts in [('first',10,[10]), ('second',10,range(1,11)), ('third',10,[6])]:
            run = sets.start('11',key,target)['id']
            lease = sets.claim('11',run,'cam')['lease']
            for count in counts:
                sets.progress('11',run,lease,count)
        sets.end_free('11',run)
        run = sets.start('11','fourth',10)['id']
        sets.set_target('11',run,15)
        sets.progress('11',run,sets.claim('11',run,'cam')['lease'],1)
        page = self.read(day='2026-12-17')
        self.assertEqual(page['workout'],dict(sets=4,reps=27,ungrouped=False))
        self.assertEqual([(r['number'],r['status'],r['reps'],r['target']) for r in page['entries']],
                         [(4,'active',1,15),(3,'stopped',6,10),(2,'completed',10,10),(1,'completed',10,10)])

    def test_board_activity_totals_filtering_ties_and_real_reps(self):
        def board(search='', category='all', offset=0):
            return leaderboard(self.boards, '11', 'activity', 'all', search, offset, category=category)
        sets = Challenges(self.store)
        for i in range(11):
            run = sets.start('11','start'+str(i),10)['id']
            lease = sets.claim('11',run,'cam')['lease']
            for count in ([1,1,10] if i < 10 else [1,1]):
                sets.progress('11',run,lease,count)
        self.store.set_owed('11', 789)
        with self.store.connection() as db:
            for i in range(43):
                key = 'event-'+str(i)
                self.store.insert_event_receipt(db,'11',key,GIFT,15,1713333333)
                self.store.record_support_quantity(db,'11',key,5)
                self.store.record_support_viewer(db,'11',key,'Cat')
            self.store.insert_event_receipt(db,'11','feed',REDEMPTION,-24,1713333333)
            self.store.record_support_viewer(db,'11','feed','Friend')
        first, second, third = [board(offset=i) for i in (0,25,50)]
        stats = first['summary']
        self.assertEqual([stats[k] for k in ('added','completed','forgiven','net','deducted')],[645,101,24,520,0])
        self.assertEqual(sum(stats['trends']['net']),520)
        self.assertEqual(first['owed'],789)
        self.assertEqual(second['summary'],stats)
        self.assertEqual([len(p['entries']) for p in (first,second,third)],[25,25,5])
        self.assertEqual(len({r['key'] for p in (first,second,third) for r in p['entries']}),55)
        completed = board(category='completed')
        self.assertEqual(completed['summary'],stats)
        self.assertEqual([r['amount'] for r in completed['entries']],[-1]+[-10]*10)
        self.assertFalse(completed['entries'][0]['complete'])
        self.assertTrue(completed['entries'][1]['complete'])
        self.assertEqual(board('@cAt')['summary']['net'],645)
        self.assertEqual(board('cat', 'forgiven')['total'],0)
        self.assertEqual(board('cat')['entries'][0]['quantity'],5)
        self.assertEqual(board('channel')['summary']['net'],-101)

    def test_board_activity_original_quantity_duplicate_receipts_and_unknown_sources(self):
        for _ in range(2):
            self.event(GIFT,'same',total=5,user_name='Cat',user_id='123')
        self.store.save_rules('11',dict(self.rules,gift_reps=25,bonuses=[]))
        with self.store.connection() as db:
            self.store.insert_event_receipt(db,'11','new','future-kind',8,1700000000)
            self.store.insert_event_receipt(db,'11','redeem',REDEMPTION,-2,1700000001)
            self.store.record_support_quantity(db,'11','redeem',5)
        report = leaderboard(self.boards,'11','activity','all','',0)
        self.assertEqual([(r['kind'],r['quantity'],r['amount']) for r in report['entries']],
                         [('gift',5,18),('fries',5,-2),('other',1,8)])

    def test_board_activity_rolling_days_include_dst_and_preserve_history_filter(self):
        from unittest.mock import patch
        from zoneinfo import ZoneInfo
        zone = ZoneInfo('America/Los_Angeles')
        now = datetime(2026,3,10,12,tzinfo=zone)
        start = datetime(2026,3,4,tzinfo=zone).timestamp()
        end = datetime(2026,3,11,tzinfo=zone).timestamp()
        self.assertEqual(end-start,167*3600)
        Challenges(self.store).daily.save('11',100,str(zone))
        with self.store.connection() as db:
            for i, ts in enumerate([start-1,start,end-1,end]):
                self.store.insert_event_receipt(db,'11',str(i),GIFT,1,ts)
                self.store.record_support_viewer(db,'11',str(i),'Cat')
        with patch('squat_capture.cloud.reports.leaderboard.leaderboard.datetime') as clock:
            clock.now.return_value = now
            for metric in ['activity','added']:
                result = leaderboard(self.boards,'11',metric,'last7','',0)
                if metric == 'activity':
                    self.assertEqual(result['total'],2)
                    self.assertEqual(result['summary']['trends']['added'],[1,0,0,0,0,0,1])
                else:
                    self.assertEqual(len(self.read(**result['dates'])['entries']),2)

    def test_midnight_set_matches_heatmap_across_years(self):
        now = datetime.fromisoformat('2027-01-01T07:59:58+00:00').timestamp()
        sets = Challenges(self.store, lambda: now)
        sets.daily.save('11',100,'America/Los_Angeles')
        run = sets.start('11','start',10)['id']
        lease = sets.claim('11',run,'cam')['lease']
        sets.progress('11',run,lease,4)
        now += 3
        sets.progress('11',run,lease,10)
        full = leaderboard(self.boards,'11','activity','all','',0)
        self.assertEqual([row['amount'] for row in full['entries']],[-10])
        for day, reps in [('2026-12-31',4),('2027-01-01',6)]:
            part, = leaderboard(self.boards,'11','activity',int(day[:4]),'',0)['entries']
            self.assertEqual((part['amount'],part['partial']),(-reps,True))
            page = self.read(day=day)
            row, = page['entries']
            self.assertTrue(row['split'])
            self.assertEqual(row['reps'],reps)
            self.assertEqual((row['set_reps'],row['target']), (10,10))
            self.assertEqual(page['workout']['reps'],reps)
            self.assertEqual(year_in_review(self.store.connection, '11',int(day[:4]))['daily'][day],reps)
        self.assertEqual(len({row['id'] for row in self.read()['entries']}),2)

    def test_mixed_page_ties_keep_daily_summary_and_filter_sets(self):
        now = datetime.fromisoformat('2026-12-15T12:00:00+00:00').timestamp()
        sets = Challenges(self.store, lambda: now)
        for i in range(17):
            run = sets.start('11',str(i),2)['id']
            sets.progress('11',run,sets.claim('11',run,'cam')['lease'],2)
        with self.store.connection() as db:
            for i in range(17):
                self.store.insert_event_receipt(db,'11',str(i),GIFT,3,now)
        entries = []
        cursor = None
        for offset in (0,25):
            page = self.read(before=cursor,day='2026-12-15')
            direct = self.read(offset=offset,day='2026-12-15')
            self.assertEqual(direct['total'],34)
            self.assertEqual(len(direct['entries']),min(25,34-offset))
            self.assertEqual(direct['entries'],page['entries'])
            self.assertEqual(page['workout']['sets'],17)
            entries.extend(page['entries'])
            cursor = page['before']
        self.assertIsNone(cursor)
        self.assertEqual(len({r['id'] for r in entries}),34)
        self.assertEqual([r['number'] for r in entries if r['source']=='sets'],list(range(17,0,-1)))
        self.assertTrue(all(r['source']==GIFT for r in self.read(filter_by='added')['entries']))
        self.assertEqual(self.read(filter_by=['sets','bits'])['entries'],entries[:17])
        self.assertIsNone(self.read(day='2026-12-15',filter_by='gifts')['workout'])

    def test_upgrade_matches_old_reports_only_when_all_run_boundaries_agree(self):
        sets = Challenges(self.store, lambda: datetime.fromisoformat('2026-12-15T12:00:00+00:00').timestamp())
        self.store.login(dict(user_id='22',login='other'), {})
        for uid in ('11','22'):
            for i in range(2):
                run = sets.start(uid,str(i),5)['id']
                lease = sets.claim(uid,run,'cam')['lease']
                sets.progress(uid,run,lease,2)
                sets.progress(uid,run,lease,5)
        with self.store.connection() as db:
            db.execute('ALTER TABLE broadcaster_rep_log DROP COLUMN challenge_seq')
            # Same total, but a report crosses a run boundary for this tenant.
            db.execute("UPDATE broadcaster_rep_log SET reps=3 WHERE user_id='22' AND reps=2")
            db.execute("UPDATE broadcaster_rep_log SET reps=1 WHERE rowid=(SELECT MAX(rowid) FROM broadcaster_rep_log)")
        self.store = Store(self.store.path,self.key)
        self.assertEqual([r['reps'] for r in self.read()['entries']],[5,5])
        unknown = ActivityHistory(self.queries).page('22','','','all',None,day='2026-12-15')
        self.assertEqual(unknown['workout'],dict(reps=10,sets=0,ungrouped=True))
        self.assertIsNone(unknown['entries'][0]['number'])
        self.assertIsNone(unknown['entries'][0]['target'])
        self.assertEqual(unknown['entries'][0]['reps'],10)
        self.assertEqual(self.store.profile('22')['lifetime'],10)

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
        details = added[0]['details']
        self.assertEqual((details['before'],details['after'],details['base'],details['bonus']), (0,18,15,3))
        self.assertEqual(details['rule']['reps'],3)
        self.assertEqual(details['rule']['bonuses'],[dict(unit=5,reps=3)])
        skipped = self.read(filter_by='skipped')['entries']
        self.assertEqual(skipped[0]['viewer'],'Anonymous')
        self.assertEqual(skipped[0]['quantity'],'10')
        self.assertEqual(skipped[0]['details']['before'],skipped[0]['details']['after'])
        self.assertIn('Below threshold',skipped[0]['reason'])
        self.assertIn('gift sender',skipped[1]['reason'])
        self.store.delete_account('11')
        with self.store.connection() as db:
            self.assertEqual(db.execute('SELECT count(*) FROM event_activity').fetchone()[0],0)
            self.assertEqual(db.execute('SELECT count(*) FROM activity_ledger').fetchone()[0],0)

    def test_balance_snapshots_survive_restart_and_detect_changes_outside_ledger(self):
        self.store.set_owed('11',100)
        self.store.set_owed('11',100)
        self.store.set_owed('11',50)
        self.event(GIFT,'gift',user_name='Cat',total=5)
        self.store = Store(self.store.path,self.key)
        page = self.read()
        audit = page['audit']
        self.assertTrue(audit['balance']['matches'])
        self.assertEqual(audit['balance']['expected'],68)
        self.assertEqual((audit['added'],audit['forgiven'],audit['added_ranked']),(18,0,18))
        self.assertEqual(page['total'],3)
        entry, = self.read(filter_by=['manual','forgiven'])['entries']
        self.assertEqual(entry['details'],dict(before=100,after=50))
        self.assertIsNone(entry['viewer_ref'])
        self.assertIsNone(self.read(viewer='Cat')['audit'])
        self.assertEqual(leaderboard(self.boards,'11','forgiven','all','',0)['total'],0)
        self.store.login(dict(user_id='12',login='other'), {})
        self.assertEqual(ActivityHistory(self.queries).page('12','','','all',None)['total'],0)
        with self.store.connection() as db:
            db.execute("UPDATE users SET owed=67 WHERE id='11'")
        self.assertFalse(self.read()['audit']['balance']['matches'])
        self.assertEqual(self.store.profile('11')['owed'],67)

    def test_workout_reduces_only_available_debt(self):
        self.store.set_owed('11',1)
        sets = Challenges(self.store)
        run = sets.start('11','begin',10)['id']
        lease = sets.claim('11',run,'page')['lease']
        for _ in range(2):
            sets.progress('11',run,lease,4)
        audit = self.read()['audit']
        self.assertEqual(audit['completed'],4)
        self.assertEqual(audit['balance']['expected'],0)
        self.assertTrue(audit['balance']['matches'])

    def test_unranked_and_legacy_subscriptions_across_pages(self):
        with self.store.connection() as db:
            for i in range(30):
                self.store.insert_event_receipt(db,'11',str(i),REDEMPTION,-1,100+i)
            self.store.insert_event_receipt(db,'11','sub','manual-prime-sub',5,140)
            self.store.insert_event_receipt(db,'11','other','manual-leaderboard-resub',5,141)
        self.assertEqual(self.read(filter_by='subs')['total'],2)
        audit = self.read(offset=25)['audit']
        self.assertTrue(audit['matches'])
        self.assertEqual((audit['added_unknown'],audit['forgiven_unknown'],audit['legacy']),(10,30,32))
        self.assertEqual(self.read(month='2026-01')['audit']['legacy'],0)
        self.assertNotIn('unattributed',leaderboard(self.boards,'11','added','all','',0,public=True))

    def test_bits_bundle_with_bonus_preserves_rate_and_provider_time(self):
        from squat_capture.cloud.integrations.twitch.eventsub.events import debt_notification
        self.store.save_rules('11',dict(self.rules,bits_bundle_reps=30,bits_bundle_unit=1000,
            bonuses=[dict(kind='bits',unit=1500,reps=1,enabled=True)]))
        event = debt_notification('11',CHEER,'notice',dict(broadcaster_user_id='11',bits=1500,
                                  user_id='33',user_name='Kitten'),123.5)
        self.store.record_debt_notification('11',event)
        item, = self.read()['entries']
        self.assertEqual(item['details']['occurred'],123.5)
        self.assertEqual((item['amount'],item['details']['base'],item['details']['bonus']),(41,30,11))
        self.assertEqual(item['details']['rule']['bundle'],dict(unit=1000,reps=30))
        with self.store.connection() as db:
            db.execute("UPDATE event_receipts SET amount=amount+1 WHERE user_id='11'")
        self.assertFalse(self.read()['audit']['balance']['matches'])

    def test_failed_change_does_not_leave_balance_or_event(self):
        self.store.set_owed('11',1000000000)
        with self.assertRaises(ValueError):
            self.event(GIFT,'full',user_name='Cat',total=5)
        self.assertEqual(self.read()['total'],1)
        self.assertTrue(self.read()['audit']['balance']['matches'])

    def test_restoration_requires_exact_reference_and_never_replays(self):
        from squat_capture.cloud.reports.activity.activity_recovery import recover
        from squat_capture.cloud.storage.backup import backup
        original = self.store.path.with_name('source.db')
        snapshot = self.store.path.with_name('backup.db')
        with self.store.connection() as db:
            self.store.insert_event_receipt(db,'11','first',REDEMPTION,-1,100)
            self.store.insert_event_receipt(db,'11','same-time',REDEMPTION,-1,100)
            db.execute("INSERT INTO fries_alerts VALUES('11','first','Kitten',1,100)")
        backup(self.store.path,original)
        with self.store.connection() as db:
            db.execute('DELETE FROM fries_alerts')
            db.execute("UPDATE event_receipts SET created=101 WHERE event_key='first'")
        self.assertEqual(recover(original,self.store.path,'11'),{})
        with self.store.connection() as db:
            db.execute("UPDATE event_receipts SET created=100 WHERE event_key='first'")
        self.assertEqual(recover(original,self.store.path,'11'),{'fries_alert':1})
        self.assertEqual(self.read()['audit']['forgiven_unknown'],2)
        recover(original,self.store.path,'11',apply=True,destination=snapshot)
        self.assertEqual(recover(original,self.store.path,'11'),{})
        self.assertEqual(self.read()['audit']['forgiven_unknown'],1)
        self.assertEqual(self.read()['total'],2)
        self.assertTrue(self.read(viewer='Kitten')['entries'][0]['recovered'])
        self.assertEqual(self.store.profile('11')['owed'],0)

    def test_avatar_lookup_uses_receipt_ids_and_skips_anonymous_events(self):
        self.event(GIFT,'gift',user_id='55',user_name='Cat',total=5)
        self.event(CHEER,'cheer',user_id='55',user_name='Cat',bits=100)
        self.event(CHEER,'anon',user_id='22',user_name='hidden',bits=500,is_anonymous=True)
        self.event(REDEMPTION,'fries',id='order',user_id='42',user_name='FriesFan',
                   redeemed_at='2026-12-15T08:00:00Z',reward=dict(id='minus',title='Treat'))
        def avatars(uid,ids):
            self.assertEqual((uid,ids),('11',{'55','42'}))
            return {'55':'https://static-cdn.jtvnw.net/avatar.png'}
        rows = ActivityHistory(self.queries,avatars).page('11','','','all',None)['entries']
        self.assertEqual(rows[0]['reward_kind'],'fries')
        self.assertNotIn('avatar',rows[1])
        self.assertTrue(rows[1]['anonymous'])
        self.assertIsNone(rows[1]['viewer_ref'])
        self.assertEqual(rows[2]['avatar'],rows[3]['avatar'])
        self.assertEqual(rows[3]['quantity'],'5')
        self.assertTrue(all('twitch_id' not in row for row in rows))

    def test_board_activity_retains_twitch_avatars_on_public_and_dashboard_rows(self):
        self.event(GIFT, 'gift', user_id='55', user_name='Cat', total=5)
        self.event(CHEER, 'cheer', user_id='55', user_name='Cat', bits=500)
        self.event(CHEER, 'anon', user_id='22', user_name='hidden', bits=500, is_anonymous=True)
        self.event(GIFT, 'other', user_id='66', user_name='Other', total=1)
        link = self.boards.share_link('11', 'create')['path'].split('/')[-1]
        self.boards.share_link('11', 'enable_activity')
        avatar = 'https://static-cdn.jtvnw.net/cat.png'

        def avatars(uid, keys):
            self.assertEqual((uid, keys), ('11', {'55', '66'}))
            return {'55': avatar, '66': 'https://example.org/other.png'}

        for public in (True, False):
            with self.subTest(public=public):
                rows = leaderboard(self.boards, '11', 'activity', 'all', '', 0, avatars=avatars,
                                   public=public, public_id=link if public else None)['entries']
                self.assertEqual([r.get('avatar') for r in rows if r['viewer'] == 'Cat'], [avatar, avatar])
                self.assertTrue(all('avatar' not in r for r in rows if r['viewer'] != 'Cat'))
                self.assertTrue(any(r['anonymous'] for r in rows))
                self.assertTrue(all('twitch_id' not in r for r in rows))

    def test_legacy_avatars_do_not_change_ranks_or_associate_tips(self):
        receipts = [
            ('manual-leaderboard-resub','Renamed','123',5),
            ('manual-prime-sub','Old_Cat',None,5),
            (CHEER,'Old_Cat',None,10),
            (GIFT,'Missing',None,3),
            ('streamlabs','Old_Cat',None,2),
            ('streamelements','TipOnly',None,1),
            (GIFT,'Anonymous',None,4),
            (REDEMPTION,'Fries',None,-1),
            ('manual-prime-sub','Bad name',None,5),
        ]
        with self.store.connection() as db:
            for i,(kind,name,identity,amount) in enumerate(receipts):
                self.store.insert_event_receipt(db,'11',str(i),kind,amount,i+1)
                self.store.record_support_viewer(db,'11',str(i),name,identity)
        balance = self.store.profile('11')['owed']
        calls = []
        def avatars(uid,keys):
            calls.append(keys)
            return {'123':'id.png','login:old_cat':'login.png','login:fries':'fries.png'}
        baseline = leaderboard(self.boards,'11','added','all','',0)['leaders']
        private = leaderboard(self.boards,'11','added','all','',0,avatars=avatars)['leaders']
        public = leaderboard(self.boards,'11','added','all','',0,avatars=avatars,public=True)['leaders']
        self.assertEqual(calls,[{'123','login:old_cat','login:missing'}]*2)
        self.assertEqual([(p['viewer_ref'],p['rank'],p['added']) for p in private],
                         [(p['viewer_ref'],p['rank'],p['added']) for p in baseline])
        self.assertEqual([p.get('avatar') for p in public],[p.get('avatar') for p in private])
        self.assertEqual([(p.get('avatar'),p['added']) for p in public if p['viewer']=='Old_Cat'],
                         [('login.png',15),(None,2)])
        self.assertEqual(len({p['key'] for p in public if p['viewer']=='Old_Cat'}),2)
        self.assertTrue(all(p['twitch']==('avatar' in p) for p in public))
        self.assertNotIn('login:',str(public))
        self.assertNotIn('viewer_ref',str(public))
        rows = ActivityHistory(self.queries,avatars).page('11','','','all',None)['entries']
        self.assertEqual(calls[-1],{'123','login:old_cat','login:missing','login:fries'})
        self.assertEqual({p['source']:p['avatar'] for p in rows if 'avatar' in p},
                         {'manual-leaderboard-resub':'id.png','manual-prime-sub':'login.png',
                          CHEER:'login.png',REDEMPTION:'fries.png'})
        self.assertEqual(self.store.profile('11')['owed'],balance)

    def test_legacy_twitch_rows_merge_before_rank_search_and_activity(self):
        start = datetime.fromisoformat('2026-01-02T12:00:00+00:00').timestamp()
        events = [
            ('manual-prime-sub', 'PixelCat', None, 5),
            (REDEMPTION, 'pixelcat', '123', 1),
            (SUBSCRIPTION, 'Runner', '99', 5),
            (REDEMPTION, 'PixelCat', None, -2),
            (REDEMPTION, 'pixelcat', '123', -1),
            ('manual-leaderboard-resub', 'PriorName', '123', 5),
        ]
        with self.store.connection() as db:
            for i,(kind,name,identity,amount) in enumerate(events):
                stamp = start + i if i < 5 else start - 86400*3
                self.store.insert_event_receipt(db,'11',str(i),kind,amount,stamp)
                self.store.record_support_viewer(db,'11',str(i),name,identity)
        balance = self.store.profile('11')['owed']
        board = leaderboard(self.boards,'11','added',2026,'',0,public=True)
        self.assertEqual(board['summary'],dict(supporters=2,squats=11))
        self.assertEqual([(p['rank'],p['added']) for p in board['leaders']],[(1,6),(2,5)])
        self.assertEqual([(d['kind'],d['squats']) for d in board['leaders'][0]['breakdown']],
                         [('sub',5),('points',1)])
        person, = leaderboard(self.boards,'11','added','all','@priorname',0)['leaders']
        self.assertEqual((person['viewer'],person['added']),('pixelcat',11))
        ref = person['viewer_ref']
        rows = self.read(year=2026,filter_by='added',viewer_ref=ref)['entries']
        self.assertEqual([r['amount'] for r in rows],[1,5])
        self.assertTrue(all(r['viewer_ref']==ref for r in rows))
        feeder, = leaderboard(self.boards,'11','forgiven',2026,'',0)['leaders']
        self.assertEqual((feeder['viewer_ref'],feeder['forgiven']),(ref,3))
        self.assertEqual(self.store.profile('11')['owed'],balance)

    def test_same_login_with_conflicting_ids_never_bridges_accounts(self):
        with self.store.connection() as db:
            for i,identity in enumerate(('12','34',None)):
                self.store.insert_event_receipt(db,'11',str(i),GIFT,1,i+1)
                self.store.record_support_viewer(db,'11',str(i),'SharedName',identity)
        board = leaderboard(self.boards,'11','added','all','',0,public=True)
        self.assertEqual(len({p['key'] for p in board['leaders']}),3)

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
        self.assertEqual(ActivityHistory(self.queries).page('22','','','all',None,viewer_ref=ref)['entries'],[])
        with self.assertRaises(ValueError):
            self.read(viewer_ref='bad')

    def test_viewer_history_paginates_without_matching_longer_names(self):
        for i in range(26):
            self.event(CHEER,str(i),user_name='Cat',bits=10)
        self.event(CHEER,'other',user_name='CatFan',bits=20)
        ref = self.read()['entries'][1]['viewer_ref']
        page = self.read(viewer_ref=ref)
        self.assertEqual(len(page['entries']),25)
        self.assertEqual(page['total'],26)
        self.assertIsNotNone(page['before'])
        last = self.read(viewer_ref=ref,before=page['before'])
        self.assertEqual([r['viewer'] for r in last['entries']],['Cat'])
        self.assertEqual(self.read(viewer_ref=ref,offset=25)['entries'],last['entries'])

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
        self.assertEqual(rows[1]['details']['occurred'],datetime.fromisoformat('2026-12-15T08:00:00+00:00').timestamp())
        self.assertEqual(rows[1]['details']['rule']['reps'],3)
        self.assertEqual(rows[1]['details']['base'],-2)
        self.assertEqual(self.read(filter_by='forgiven')['entries'][0]['viewer'],'Cat')
        self.assertEqual(self.read(viewer='Mouse')['entries'][0]['reason'],'No squats owed')
        self.assertEqual(self.store.profile('11')['owed'],0)

    def test_tip_receipts_and_disabled_rules(self):
        from squat_capture.cloud.integrations.donations.donations import Donations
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

    def test_subscriber_months_are_not_contributions(self):
        fields = dict(user_id='123', user_name='Cat', tier='1000')
        self.event(SUBSCRIPTION, 'first', is_gift=False, **fields)
        self.assertNotIn('subscription_months', self.read()['entries'][0]['details'])
        self.event(RESUBSCRIPTION, 'share', cumulative_months=5, **fields)
        self.event(RESUBSCRIPTION, 'retry', cumulative_months=5, **fields)
        paired, credited = self.read()['entries']
        self.assertEqual(paired['amount'], 0)
        self.assertNotIn('subscription_months', paired['details'])
        self.assertEqual(credited['details']['subscription_months'], 5)
        self.event(RESUBSCRIPTION, 'later', cumulative_months=6, **fields)
        self.event(SUBSCRIPTION, 'paired', is_gift=False, **fields)
        board = leaderboard(LeaderboardRepository(self.store.connection), '11','added','all','',0,public=True)
        self.assertEqual(board['leaders'][0]['breakdown'], [
            dict(kind='sub', quantity=2, months=6, squats=2*self.rules['sub_reps'], bonus=0)])
        self.event(SUBSCRIPTION, 'gifted', is_gift=True, cumulative_months=1, **fields)
        self.assertNotIn('subscription_months', self.read()['entries'][0]['details'])
        self.event(SUBSCRIPTION, 'new', is_gift=False, cumulative_months=1, user_id='124', user_name='Kit')
        self.assertEqual(self.read()['entries'][0]['details']['subscription_months'], 1)

    def test_report_credit_is_limited_to_activity_and_rankings(self):
        from squat_capture.cloud.reports.leaderboard.ranking import ranking
        import sqlite3
        stamp = datetime.fromisoformat('2026-06-02T01:00:00+00:00').timestamp()
        previous = self.store.profile('11')
        credit = ('11','report:unique',stamp,'4321','Kit','Prime resub · Manual',5,5)
        sql = '''INSERT INTO subscription_credits(user_id,event_key,created,twitch_id,viewer,label,amount,months)
                 VALUES(?,?,?,?,?,?,?,?)'''
        with self.store.connection() as db:
            db.execute(sql, credit)
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute(sql, credit)
            self.assertEqual(ranking(db,'11',[])[0]['ranked'],0)
            self.assertEqual(db.execute('SELECT COUNT(*) FROM event_receipts').fetchone()[0],0)
        self.assertEqual(self.store.profile('11'),previous)
        self.assertEqual(self.read(month='2026-05')['total'],0)
        page = self.read(month='2026-06')
        self.assertTrue(page['audit']['matches'] and page['audit']['balance']['matches'])
        self.assertEqual(page['audit']['report_only'],5)
        row, = self.read(filter_by='subs')['entries']
        self.assertEqual((row['amount'],row['viewer'],row['details']), (5,'Kit',dict(subscription_months=5,report_only=True)))
        self.assertEqual(self.read(viewer_ref=row['viewer_ref'])['total'],1)
        repo = LeaderboardRepository(self.store.connection)
        for public in (False,True):
            result = leaderboard(repo,'11','added',2026,'',0,public=public)
            self.assertEqual(result['leaders'][0]['added'],5)
            self.assertEqual(leaderboard(repo,'11','added',2025,'',0,public=public)['total'],0)
            self.assertEqual(leaderboard(repo,'11','forgiven','all','',0,public=public)['total'],0)
        self.assertEqual(result['leaders'][0]['breakdown'],[dict(kind='sub',quantity=1,months=5,squats=5,bonus=0)])
        self.store.login(dict(user_id='22',login='other'), {})
        self.assertEqual(leaderboard(repo,'22','added','all','',0,public=True)['total'],0)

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
        for i in range(2):
            page = self.read(month='2026-12',before=cursor)
            self.assertEqual(page['total'],34)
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
        self.assertEqual(len(matches('bits','added','skipped')),17)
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
        from unittest.mock import patch
        with patch('squat_capture.cloud.reports.leaderboard.leaderboard.datetime') as clock:
            clock.now.return_value = datetime.fromisoformat('2026-03-08T16:00:00-07:00')
            today = leaderboard(self.boards,'11','activity','today','',0)
        self.assertEqual(today['summary']['trends']['added'], [5]+[0]*10+[5])
        self.assertEqual(len(self.read(day='2026-03-08',filter_by='gifts')['entries']),1)
        self.assertEqual(len(self.read(filter_by='gifts')['entries']),3)
        self.assertEqual(self.read(filter_by='points')['entries'],[])
        with self.assertRaises(ValueError):
            self.read(day='2026-02-29')
        with self.assertRaises(ValueError):
            self.read(day='2026-03-08',month='2026-03')
