"""Cloud security-boundary tests; no real Twitch credentials or network calls."""
import re
import http.client
import json
import tempfile
import threading
import unittest
from contextlib import closing
from dataclasses import replace
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from unittest.mock import Mock, patch

try:
    from cryptography.fernet import Fernet
except ImportError:
    Fernet = None

if Fernet:
    from squat_capture.cloud.year_in_review import year_in_review
    from squat_capture.cloud.store import Store, digest
    from squat_capture.cloud.server import Settings, make_handler, ThreadingHTTPServer
    from squat_capture.cloud.oauth import TwitchOAuth
    from squat_capture.cloud.twitch_data import TwitchData
    from squat_capture.cloud.community import Community


class TestCreditConflict(Exception):
    pass


def register_test_credit(actions, credit_owed_once):
    def record(uid, event_id):
        if event_id == 'blocked':
            raise TestCreditConflict('Credit is unavailable')
        return {'credited': credit_owed_once(uid, 'test-credit', event_id, 3)}

    def on_error(error):
        if isinstance(error, TestCreditConflict):
            return 409, {'error': str(error)}
        return None

    actions.command('/api/test-credit', record, fields=('event_id',), on_error=on_error)


@unittest.skipUnless(Fernet, 'Install requirements-cloud.txt to run cloud tests')
class CloudTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.key = Fernet.generate_key()
        self.store = Store(Path(self.directory.name) / 'cloud.sqlite3', self.key)
        self.a = self.store.login({'user_id':'11','login':'alice'}, {'access_token':'TEST-ACCESS-A','refresh_token':'TEST-REFRESH-A'})
        self.b = self.store.login({'user_id':'22','login':'bob'}, {'access_token':'TEST-ACCESS-B'})
        self.settings = Settings('http://127.0.0.1:8090','test-client','test-secret',self.key.decode(),str(self.store.path),
                                 development=True,community_owner_id='11')
        self.now = [1_800_000_000.0]
        self.community = Community(self.store,'11',clock=lambda:self.now[0])
        self.oauth = Mock()
        self.oauth.authorize_url.side_effect = lambda state: 'https://id.twitch.tv/oauth2/authorize?state='+state
        self.oauth.exchange.return_value = ({'user_id':'11','login':'alice'}, {'access_token':'TEST-ACCESS-A'})
        self.server = ThreadingHTTPServer(('127.0.0.1',0), make_handler(self.settings,self.store,self.oauth,
                                                                         community=self.community,
                                                                         features=(register_test_credit,)))
        self.thread = threading.Thread(target=self.server.serve_forever,daemon=True)
        self.thread.start()
        self.addCleanup(self.close_server)

    def close_server(self):
        self.server.shutdown(); self.server.server_close(); self.thread.join()

    def call(self, path, method='GET', token=None, body=None, headers=None):
        request_headers = {'Host':urlsplit(self.settings.origin).netloc}
        if token:
            request_headers['Cookie'] = ('sc_session=' if self.settings.development else '__Host-sc_session=') + token
        if body is not None:
            body = json.dumps(body)
            request_headers.update({'Content-Type':'application/json','Origin':self.settings.origin})
            if token and self.store.session(token):
                request_headers['X-CSRF-Token'] = self.store.session(token)['csrf']
        request_headers.update(headers or {})
        connection = http.client.HTTPConnection(*self.server.server_address, timeout=3)
        try:
            connection.request(method,path,body=body,headers=request_headers)
            response = connection.getresponse()
            return response.status, response.read(), response.getheaders()
        finally:
            connection.close()

    def test_welcome_oauth_tabs_return_only_to_review(self):
        def begin(tab, channel):
            url = '/viewer/login?flow=welcome&review=redeem&reward=feed&price=3&round=1&move=arms&tab='+tab+'&channel='+channel
            _, _, headers = self.call(url)
            cookie = dict(headers)['Set-Cookie'].split(';')[0]
            state = parse_qs(urlsplit(dict(headers)['Location']).query)['state'][0]
            return '/auth/callback?state='+state, cookie

        left, first = begin('play','alice')
        right, second = begin('support','other')
        self.assertNotEqual(first.split('=')[0], second.split('=')[0])
        self.assertEqual(self.call(left+'&code=x',headers={'Cookie':second})[0],400)
        cookies = {'Cookie':first+'; '+second}
        before = self.store.profile('11')['owed']
        cancelled = dict(self.call(right+'&error=access_denied',headers=cookies)[2])['Location']
        self.assertTrue(cancelled.endswith('#support'))
        self.assertIn('channel=other',cancelled)
        self.assertNotIn('review=',cancelled)
        self.oauth.exchange.assert_not_called()
        dest = dict(self.call(left+'&code=x',headers=cookies)[2])['Location']
        self.assertTrue(dest.startswith('/viewer?') and dest.endswith('#play'))
        for key in ('review=redeem','channel=alice','move=arms','price=3','reward=feed','round=1'):
            self.assertIn(key,dest)
        self.assertEqual(self.call(left+'&code=x',headers=cookies)[0],400)
        self.oauth.exchange.assert_called_once()
        self.assertEqual(self.store.profile('11')['owed'],before)

    def test_welcome_restricted_destinations_and_failure(self):
        from squat_capture.cloud.login_view import login_view, return_url
        for unsafe in ('//outside.invalid','https://outside.invalid','/api/me','/auth/twitch','/viewer/login'):
            self.assertEqual(return_url(login_view(dict(flow=['welcome'],next=[unsafe]),'admin'),'ok'),'/')
        _,_,headers = self.call('/viewer/login?flow=welcome&channel=alice&move=march&review=join')
        cookie = dict(headers)['Set-Cookie'].split(';')[0]
        self.oauth.exchange.side_effect = RuntimeError('private')
        target = '/auth/callback?'+urlsplit(dict(headers)['Location']).query+'&code=test'
        dest = dict(self.call(target,headers={'Cookie':cookie})[2])['Location']
        self.assertEqual(dest,'/viewer?channel=alice&move=march&login=failed#play')
        self.assertEqual(self.call('/api/community/catalog')[0],404)

    def test_welcome_home_and_host_deep_link(self):
        from squat_capture.cloud.login_view import login_view, return_url
        self.assertEqual(return_url(login_view(dict(flow=['welcome'],tab=['home']),'viewer'),'ok'),'/')
        location = dict(self.call('/leaderboard?type=activity&year=2026&token=private')[2])['Location']
        query = parse_qs(urlsplit(location).query)
        self.assertEqual(query['next'], ['/leaderboard?type=activity&year=2026'])
        self.store.finish_onboarding('11')
        _,_,headers = self.call('/auth/twitch?flow=welcome&'+urlsplit(location).query)
        cookie = dict(headers)['Set-Cookie'].split(';')[0]
        target = '/auth/callback?'+urlsplit(dict(headers)['Location']).query+'&code=test'
        dest = dict(self.call(target,headers={'Cookie':cookie})[2])['Location']
        self.assertEqual(dest,query['next'][0])
        self.assertFalse(self.store.onboarding_pending('11'))

    def test_download_budget(self):
        from squat_capture.cloud.download_budget import DownloadBudget
        from concurrent.futures import ThreadPoolExecutor
        from sqlite3 import OperationalError

        handler = self.server.RequestHandlerClass
        budget = handler.download_budget
        url = '/assets/fry-day.webm'
        status, body, headers = self.call(url)
        self.assertEqual(status, 200)
        self.assertFalse(Path(budget.path).exists())
        with self.assertRaises(ValueError):
            replace(self.settings, public_download_mb=-1)
        handler.download_budget = DownloadBudget(self.settings.database, 1)
        with ThreadPoolExecutor(max_workers=4) as pool:
            codes = list(pool.map(lambda _: self.call(url)[0], range(4)))
        self.assertEqual(codes.count(200), 1_000_000 // len(body))
        self.assertEqual(set(codes), {200, 429})
        handler.download_budget = DownloadBudget(self.settings.database, 1)
        status, raw, blocked = self.call(url + '?cache=2')
        self.assertEqual((status, raw), (429, b''))
        self.assertGreater(int(dict(blocked)['Retry-After']), 0)
        self.assertEqual(dict(blocked)['Cache-Control'], 'no-store')
        self.assertEqual(self.call(url, headers={'If-None-Match':dict(headers)['ETag']})[0], 304)
        self.assertEqual(self.call('/api/me', token=self.a)[0], 200)
        self.assertEqual(self.call('/assets/cloud.css')[0], 200)
        self.assertEqual(self.call('/health')[0], 200)
        with patch.object(handler.download_budget, 'reserve', side_effect=OperationalError()):
            self.assertEqual(self.call(url)[0], 503)
        budget = handler.download_budget
        december = datetime(2020, 12, 31, 23, 59, 59, tzinfo=timezone.utc)
        self.assertEqual(budget.reserve(1_000_000, december), 0)
        self.assertEqual(budget.reserve(1, december), 1)
        self.assertEqual(budget.reserve(1, datetime(2021, 1, 1, tzinfo=timezone.utc)), 0)

    def test_download_budget_compressed_size(self):
        from squat_capture.cloud.download_budget import DownloadBudget
        from squat_capture.cloud.transfer import asset_response
        asset = Path(self.directory.name) / 'camera.wasm'
        asset.write_bytes(b'A' * 1_200_000)
        budget = DownloadBudget(self.settings.database, 1)
        request = Mock(headers={'Accept-Encoding':'gzip'}, download_budget=budget)
        asset_response(request, asset, 'application/wasm')
        status, body, _ = request.reply.call_args.args
        self.assertEqual(status, 200)
        self.assertLess(len(body), 1_000_000)
        self.assertEqual(budget.reserve(1_000_000 - len(body)), 0)
        self.assertGreater(budget.reserve(1), 0)
        self.assertFalse(budget.protects('text/javascript', 1_200_000))
        self.assertFalse(budget.protects('image/webp', 128 * 1024 - 1))

    def test_console_health_and_recap(self):
        path = '/api/me?console=1'
        def snapshot(checked, state='connected'):
            with patch.object(self.store, 'auth_health', return_value={'checked':checked, 'state':state}), \
                 patch.object(self.store, 'stream_summary',
                              return_value={'state':'offline', 'ended':1000, 'checked':checked}):
                status, body, headers = self.call(path, token=self.a)
                self.assertEqual(status, 200)
                return dict(headers)['ETag'], json.loads(body)['stream']
        tag, stream = snapshot(1901)
        self.assertNotIn('checked', stream)
        self.assertEqual(tag, snapshot(1902)[0])
        self.assertNotEqual(tag, snapshot(1902, 'checking')[0])
        self.assertEqual(snapshot(1900)[1]['checked'], 1900)

    def test_console_events(self):
        events = '/api/me/events?overlay=1'
        path = '/api/me?console=1&overlay=1'
        self.assertEqual(self.call(events)[0], 401)
        self.assertEqual(self.call(events, token=self.a)[0], 406)
        self.assertEqual(self.call(events, token=self.a, headers={'Origin':'https://example.org'})[0], 403)
        streams = self.store.console_updates
        with streams.subscribe('11'), streams.subscribe('11'):
            self.assertEqual(self.call(events, token=self.a, headers={'Accept':'text/event-stream'})[0], 503)
        headers = {'Host':urlsplit(self.settings.origin).netloc, 'Accept':'text/event-stream',
                   'Cookie':'sc_session=' + self.a}
        with closing(http.client.HTTPConnection(*self.server.server_address, timeout=6)) as conn:
            conn.request('GET', events, headers=headers)
            response = conn.getresponse()
            self.assertEqual(response.status, 200)
            def packet():
                line = response.readline()
                self.assertEqual(response.readline(), b'\n')
                return line.strip()
            def expected():
                status, raw, meta = self.call(path, token=self.a)
                self.assertEqual(status, 200)
                self.assertNotIn('checked', json.loads(raw)['authorization'])
                return b'data: ' + dict(meta)['ETag'].encode()
            first = packet()
            self.assertEqual(first, expected())
            self.assertIn('checked', json.loads(self.call('/api/me', token=self.a)[1])['authorization'])
            self.store.console_updates.notify('11')
            self.assertEqual(packet(), b'data: .')
            self.store.set_owed('11', 17)
            second = packet()
            self.assertNotEqual(second, first)
            self.assertEqual(second, expected())
            self.store.logout(self.a)
            self.store.console_updates.notify('11')
            self.assertEqual(response.readline(), b'event: invalid\n')
            self.assertEqual(response.read(), b'data: 1\n\n')

    def test_public_assets_compress_and_revalidate(self):
        import gzip
        path = '/assets/cloud.css'
        status, raw, headers = self.call(path, headers={'Accept-Encoding':'gzip;q=0'})
        self.assertEqual(status, 200)
        self.assertNotIn('Content-Encoding', dict(headers))
        self.assertEqual(dict(headers)['Cache-Control'], 'public, no-cache')
        status, zipped, zipped_headers = self.call(path, headers={'Accept-Encoding':'br, gzip'})
        self.assertEqual(status, 200)
        self.assertEqual(gzip.decompress(zipped), raw)
        self.assertLess(len(zipped), len(raw))
        self.assertEqual(dict(zipped_headers)['Vary'], 'Accept-Encoding')
        tag = dict(headers)['ETag']
        self.assertEqual(dict(zipped_headers)['ETag'], tag)
        self.assertEqual(self.call(path, headers={'If-None-Match':tag})[:2], (304, b''))
        self.assertEqual(self.call(path, headers={'If-None-Match':'"old"'})[0], 200)
        self.assertIn('max-age=86400', dict(self.call('/assets/fry-day.webm')[2])['Cache-Control'])

    def test_asset_routes_only_expose_listed_files(self):
        for path in ('/assets/index.html', '/assets/studio/limits.json', '/assets/../cloud/cloud.js',
                     '/static/cloud/cloud.js', '/assets/react/vision/vision_wasm_internal.js.map'):
            self.assertEqual(self.call(path)[0], 404, path)
        for path, mime, policy in (
            ('/assets/rewardDraft.mjs', 'text/javascript', 'no-cache'),
            ('/static/control/css/tokens.css', 'text/css', 'no-cache'),
            ('/assets/exerfries-logo-4193250a61.webp', 'image/webp', 'immutable'),
        ):
            status, body, headers = self.call(path)
            self.assertEqual(status, 200)
            self.assertTrue(body)
            self.assertIn(mime, dict(headers)['Content-Type'])
            self.assertIn(policy, dict(headers)['Cache-Control'])
            self.assertEqual(self.call(path, headers={'If-None-Match': dict(headers)['ETag']})[:2], (304, b''))

    def test_snapshots_always_check_access_and_changes(self):
        overlay = '/api/overlay/' + self.store.rotate_overlay('11')
        for path, token in [('/api/me', self.a), (overlay, None)]:
            status, _, headers = self.call(path, token=token)
            self.assertEqual(status, 200)
            self.assertEqual(dict(headers)['Cache-Control'], 'no-store')
            check = {'If-None-Match':dict(headers)['ETag']}
            status, body, headers = self.call(path, token=token, headers=check)
            self.assertEqual((status, body), (304, b''))
            self.assertEqual(dict(headers)['Cache-Control'], 'no-store')
            self.assertNotIn('Content-Length', dict(headers))
            if token:
                self.assertEqual(self.call(path, headers=check)[0], 401)
                self.assertEqual(self.call(path, token=self.b, headers=check)[0], 200)
            self.store.set_owed('11', 3 if token else 4)
            self.assertEqual(self.call(path, token=token, headers=check)[0], 200)
        self.store.rotate_overlay('11')
        self.assertEqual(self.call(overlay, headers=check)[0], 404)

    def test_idle_overlay_only_sends_pings_for_compatible_clients(self):
        from io import BytesIO
        from squat_capture.cloud.overlay_stream import OverlayReader
        for heartbeat in (True, False):
            reader = OverlayReader(None, None, access=None)
            reader.snapshot = Mock(side_effect=[{'owed':5}, {'owed':5}, {'owed':4}, None])
            sink = Mock(wfile=BytesIO())
            reader.stream(sink, 'demo', Mock(), heartbeat)
            data = sink.wfile.getvalue()
            self.assertEqual(data.count(b'event: ping'), int(heartbeat))
            self.assertEqual(data.count(b'data: {"owed":5}'), 1 if heartbeat else 2)
            self.assertTrue(data.endswith(b'data: {"owed":4}\n\nevent: invalid\ndata: {}\n\n'))

    def test_public_breakdown_and_totals_share_channel_calendar_boundaries(self):
        from squat_capture.cloud import activity_audit
        from squat_capture.cloud.events import CHEER, REDEMPTION

        _, raw, _ = self.call('/api/studio/leaderboard/share', 'POST', self.a, {'action':'create'})
        api = '/api' + json.loads(raw)['path']
        # Pacific midnight is 08:00 UTC in December. Include both sides of midnight
        # and the final second before the week, month and year began.
        stamps = ['2026-12-17T08:00:00Z', '2026-12-17T07:59:59Z', '2026-12-14T07:59:59Z',
                  '2026-12-01T07:59:59Z', '2026-01-01T07:59:59Z']
        with self.store.connection() as db:
            db.execute("INSERT INTO broadcaster_rep_limits VALUES('11',100,'America/Los_Angeles')")
            for stamp in stamps:
                for kind, amount in [(CHEER,30), (REDEMPTION,-1)]:
                    key = kind + stamp
                    self.store.insert_event_receipt(db,'11',key,kind,amount,datetime.fromisoformat(stamp).timestamp())
                    self.store.record_support_viewer(db,'11',key,'Peach','333')
                    if kind == CHEER:
                        activity_audit.event(db,'11',key,dict(quantity=1000,bonus=10))

        now = datetime.fromisoformat('2026-12-18T01:00:00Z')  # Still Dec 17 in Pacific time
        with patch('squat_capture.cloud.leaderboard.datetime') as clock:
            clock.now.side_effect = now.astimezone
            for period, count in [('today',1), ('week',2), ('month',3), ('year',4),
                                  ('all',5), ('2026',4), ('2025',1)]:
                for metric in ('added','forgiven'):
                    with self.subTest(period=period, metric=metric):
                        status, raw, _ = self.call(f'{api}?period={period}&metric={metric}')
                        self.assertEqual(status,200,raw)
                        board = json.loads(raw)
                        person, = board['leaders']
                        expected = (dict(kind='bits',quantity=1000*count,squats=30*count,bonus=10*count)
                                    if metric == 'added' else dict(kind='fries',quantity=count,squats=count,bonus=0))
                        self.assertEqual(person['breakdown'],[expected])
                        self.assertEqual(person[metric],expected['squats'])
                        self.assertEqual(board['summary'],dict(supporters=1,squats=expected['squats']))

    def test_public_activity_requires_specific_consent_and_only_shares_safe_fields(self):
        def share(action, token=self.a):
            status, raw, _ = self.call('/api/studio/leaderboard/share','POST',token,{'action':action})
            self.assertEqual(status,200)
            return json.loads(raw)
        link = share('create')
        self.assertFalse(link['activity'])
        board = '/api'+link['path']
        url = board+'?metric=activity&period=all'
        self.assertEqual(self.call(url)[0],403)
        self.assertEqual(self.call(url+'&search=Hidden',token=self.a)[0],403)
        self.store.set_owed('11',812)
        for uid in ('11','22'):
            self.store.receive_event(uid,'channel.cheer','secret-key',
                dict(broadcaster_user_id=uid,user_id='937239',user_name='Hidden',bits=500,is_anonymous=uid=='11'))
        with self.store.connection() as db:
            self.store.insert_event_receipt(db,'11','streamlabs:private','streamlabs',13,1710000000)
            self.store.record_support_viewer(db,'11','streamlabs:private','Anonymous')
            self.store.record_support_quantity(db,'11','streamlabs:private','86.78','USD')
        private = dict(metric='activity',period='all',category='added',search='',offset=0)
        self.assertEqual(self.call('/api/studio/leaderboard','POST',self.a,private)[0],200)
        share('create',self.b)
        share('enable_activity',self.b)
        self.assertEqual(self.call(url)[0],403)
        self.assertTrue(share('enable_activity')['activity'])
        self.assertTrue(json.loads(self.call(board)[1])['activity_enabled'])
        status, raw, headers = self.call(url)
        self.assertEqual(status,200,raw)
        data = json.loads(raw)
        self.assertEqual(data['total'],2)
        self.assertEqual(data['summary']['added'],23)
        self.assertTrue(all(e['anonymous'] and 'avatar' not in e for e in data['entries']))
        for field in ('937239','secret-key','Hidden','private','86.78','USD','owed_before','viewer_ref','adjustment'):
            self.assertNotIn(field,raw.decode())
        hidden = json.loads(self.call(url+'&search=Hidden')[1])
        self.assertEqual((hidden['total'],hidden['summary']['added']),(0,0))
        self.assertEqual(self.call(url+'&category=adjustment')[0],400)
        self.assertEqual(self.call(url+'&category=added&offset=0&search=')[0],200)
        share('disable_activity')
        self.assertEqual(self.call(url,headers={'If-None-Match':dict(headers)['ETag']})[0],403)
        self.assertEqual(self.call(board)[0],200)
        share('enable_activity')
        share('disable')
        self.assertEqual(self.call(url)[0],404)
        self.assertFalse(share('create')['activity'])

    def test_public_leaderboard_is_opt_in_isolated_and_revocable(self):
        manage = '/api/studio/leaderboard/share'
        def share(action, token=self.a):
            status, raw, _ = self.call(manage, 'POST', token, {'action':action})
            self.assertEqual(status, 200, raw)
            return json.loads(raw)['path']

        viewer = self.store.login({'user_id':'77','login':'participant'}, {}, role='viewer')
        for token, code in ((None,401), (viewer,403)):
            self.assertEqual(self.call(manage,'POST',token,{'action':'create'})[0],code)
        self.assertEqual(self.call(manage,'POST',self.a,{'action':'create'},{'X-CSRF-Token':'bad'})[0],403)
        self.assertEqual(self.call(manage,'POST',self.a,{'action':'disable','uid':'22'})[0],400)
        self.assertIsNone(share('status'))
        overlay = self.store.rotate_overlay('11')
        for uid, name in [('11','Peach'), ('22','Private')]:
            self.store.receive_event(uid,'channel.cheer','private-key-'+uid,
                                     dict(broadcaster_user_id=uid, user_name=name, user_id='333', bits=500))
        owed = self.store.profile('11')['owed']
        path = share('create')
        self.assertRegex(path, r'^/leaderboard/[A-Za-z0-9_-]{32}$')
        self.assertEqual(share('create'),path)
        self.assertIsNone(share('status', self.b))
        self.assertIsNone(self.store.overlay_owner(path.split('/')[-1]))
        self.assertEqual(self.call('/leaderboard/'+overlay)[0],404)
        status, html, headers = self.call(path)
        self.assertEqual(status,200)
        self.assertIn(b'data-surface="public-leaderboard"',html)
        self.assertIn(b'/assets/exerfries.css',html)
        self.assertNotIn(b'cloud-console',html)
        self.assertIn(('X-Robots-Tag','noindex, nofollow'),headers)
        api = '/api'+path
        tag = dict(self.call(api)[2])['ETag']
        self.assertEqual(self.call(api, headers={'If-None-Match':tag})[:2], (304, b''))
        self.assertIsNone(json.loads(self.call(api)[1])['channel_avatar'])
        avatar = 'https://static-cdn.jtvnw.net/jtv_user_pictures/alice.png'
        self.store.set_avatar('11', avatar)
        self.store.set_avatar('22', 'https://static-cdn.jtvnw.net/jtv_user_pictures/bob.png')
        for token in (None, self.b, viewer):
            status, raw, _ = self.call(api+'?period=all&search=Peach',token=token)
            self.assertEqual(status,200)
            result = json.loads(raw)
            self.assertEqual(set(result), {'leaders','years','total','channel','channel_avatar','owed','summary'})
            self.assertEqual(result['owed'], owed)
            self.assertEqual(result['channel'], 'alice')
            self.assertEqual(result['channel_avatar'], avatar)
            self.assertEqual(result['summary'], {'supporters':1, 'squats':10})
            self.assertRegex(result['leaders'][0].pop('key'), r'^[0-9a-f]{24}$')
            self.assertEqual(result['leaders'],[dict(anonymous=False,twitch=True,viewer='Peach',rank=1,added=10,
                breakdown=[dict(kind='bits',quantity=500,squats=10,bonus=0)])])
        self.assertEqual(json.loads(self.call(api+'?period=all')[1])['total'],1)
        empty = json.loads(self.call(api+'?metric=forgiven')[1])
        self.assertEqual(empty['total'],0)
        self.assertEqual(empty['channel_avatar'], avatar)
        self.assertEqual(empty['owed'], owed)
        self.store.set_avatar('11', 'https://static-cdn.jtvnw.net.example.org/private.png')
        self.assertIsNone(json.loads(self.call(api)[1])['channel_avatar'])
        for bad in ('uid=22','period=bad','offset=-1','metric=owed','search='+'a'*101,'search=a&search=b'):
            self.assertEqual(self.call(api+'?'+bad)[0],400)
        self.assertEqual(self.call(api,'POST',body={'action':'disable'})[0],401)
        share('disable', self.b)
        self.assertEqual(self.call(api)[0],200)
        self.assertIsNone(share('disable'))
        replacement = share('create')
        self.assertNotEqual(path,replacement)
        self.assertEqual(self.call(api)[0],404)
        self.assertEqual(self.call(path)[0],404)
        self.assertEqual(self.store.profile('11')['owed'],owed)
        self.assertEqual(self.store.overlay_owner(overlay),'11')
        self.store.delete_account('11')
        self.assertEqual(self.call(replacement)[0],404)

    def test_public_balance_is_current_and_independent_of_rank_filters(self):
        _, raw, _ = self.call('/api/studio/leaderboard/share', 'POST', self.a, {'action':'create'})
        api = '/api' + json.loads(raw)['path']
        self.store.set_owed('22', 90)
        for balance in (1234, 1233, 0):
            self.store.set_owed('11', balance)
            for query in ('?period=all', '?period=2001&metric=forgiven&search=Nobody'):
                result = json.loads(self.call(api + query, token=self.b)[1])
                self.assertEqual(result['owed'], balance)
                self.assertEqual(result['summary'], {'supporters':0, 'squats':0})

    def test_activity_is_private_and_read_only(self):
        path = '/api/studio/activity'
        filters = dict(month='', viewer='', filter_by='all', before=None)
        self.store.receive_event('11','channel.cheer','private-key',
                                 dict(broadcaster_user_id='11', user_name='Alice', bits=500))
        viewer = self.store.login({'user_id':'77','login':'participant'}, {}, role='viewer')
        self.assertEqual(self.call(path,'POST',viewer,filters)[0],403)
        self.assertEqual(self.call(path,'POST',self.a,filters,{'X-CSRF-Token':'bad'})[0],403)
        self.assertEqual(self.call(path,'POST',self.a,dict(filters,uid='22'))[0],400)
        self.assertEqual(self.call(path,'POST',self.a,dict(filters,month='2026-13'))[0],400)
        self.assertEqual(self.call(path,'POST',self.a,dict(filters,day='2026-02-29'))[0],400)
        self.assertEqual(self.call(path,'POST',self.a,dict(filters,day='',filter_by='bits'))[0],200)
        self.assertEqual(self.call(path,'POST',self.a,dict(filters,before=[0,-1]))[0],400)
        for offset in (-1,True,1.5,'25',2**63):
            self.assertEqual(self.call(path,'POST',self.a,dict(filters,offset=offset))[0],400)
        self.assertEqual(self.call(path,'POST',self.a,dict(filters,before=[0,1],offset=25))[0],400)
        beyond = json.loads(self.call(path,'POST',self.a,dict(filters,offset=25))[1])
        self.assertEqual((beyond['total'],beyond['entries']),(1,[]))
        self.assertEqual(json.loads(self.call(path,'POST',self.b,dict(filters,offset=0))[1])['total'],0)
        self.assertEqual(json.loads(self.call(path,'POST',self.b,filters)[1])['entries'],[])
        initial = self.store.profile('11')['owed']
        status,raw,_ = self.call(path,'POST',self.a,dict(filters,viewer='@ali'))
        self.assertEqual(status,200)
        self.assertNotIn(b'private-key',raw)
        self.assertEqual(json.loads(raw)['entries'][0]['viewer'],'Alice')
        self.assertEqual(self.store.profile('11')['owed'],initial)

    def test_leaderboard_and_drilldown_use_channel_local_year_and_owner(self):
        self.store.receive_event('11','channel.subscribe','new',{
            'broadcaster_user_id':'11','user_id':'33333','user_name':'Cat','is_gift':False})
        with self.store.connection() as db:
            db.execute("INSERT OR REPLACE INTO broadcaster_rep_limits VALUES ('11',100,'America/Los_Angeles')")
            db.execute("UPDATE event_receipts SET created=? WHERE user_id='11'",
                       (datetime.fromisoformat('2027-01-01T07:59:59+00:00').timestamp(),))
        query = dict(metric='added',period=2026,search='',offset=0)
        board = self.post_guide('studio/leaderboard',query)
        report = self.post_guide('studio/history',{'year':2026})
        self.assertEqual((board['total'],board['leaders']),(1,report['leaders']))
        self.assertEqual(self.post_guide('studio/leaderboard',query,account=self.b)['total'],0)
        self.assertEqual(self.post_guide('studio/leaderboard',dict(query,period=2027))['total'],0)
        self.post_guide('studio/leaderboard',dict(query,period=True),400)
        self.post_guide('studio/leaderboard',dict(query,metric='bad'),400)
        self.post_guide('studio/leaderboard',dict(query,offset=-1),400)
        params = dict(month='',viewer='',viewer_ref=board['leaders'][0]['viewer_ref'],
                      filter_by='added',before=None,**board['dates'])
        row, = self.post_guide('studio/activity',params)['entries']
        self.assertEqual(row['amount'],5)
        self.assertEqual(self.post_guide('studio/activity',dict(params,year=2027))['entries'],[])
        self.post_guide('studio/activity',dict(params,month='2026-12'),400)

    def test_device_calendar_across_public_private_and_drilldown(self):
        from urllib.parse import urlencode
        share = '/api/studio/leaderboard/share'
        api = '/api' + json.loads(self.call(share,'POST',self.a,{'action':'create'})[1])['path']
        self.assertEqual(self.call(api+'?metric=activity&timezone=Asia%2FTokyo')[0],403)
        self.call(share,'POST',self.a,{'action':'enable_activity'})
        now = datetime.fromisoformat('2027-01-01T01:00:00+00:00')
        with self.store.connection() as db:
            db.execute("INSERT OR REPLACE INTO broadcaster_rep_limits VALUES ('11',100,'America/Los_Angeles')")
            for i,(at,amount) in enumerate([('2026-12-31T14:59:59',10),('2026-12-31T15:00:00',3),
                                             ('2027-01-01T00:15:00',-2)]):
                ts = datetime.fromisoformat(at+'+00:00').timestamp()
                self.store.insert_event_receipt(db,'11',str(i),'channel.cheer',amount,ts)
                self.store.record_support_viewer(db,'11',str(i),'Cat')
        with patch('squat_capture.cloud.leaderboard.datetime') as clock:
            clock.now.side_effect = now.astimezone
            for zone,day,years,added in [('America/Los_Angeles','2026-12-31',[2026],13),
                                         ('Asia/Tokyo','2027-01-01',[2027,2026],3)]:
                for period in ('today','month','year'):
                    for metric in ('added','forgiven','activity'):
                        query = dict(metric=metric,period=period,search='Cat',offset=0,timezone=zone,category='all')
                        private = self.post_guide('studio/leaderboard',query)
                        public = json.loads(self.call(api+'?'+urlencode(query))[1])
                        for data in (public,private):
                            self.assertEqual((data['timezone'],data['years']),(zone,years))
                            if metric=='activity':
                                self.assertEqual((data['today'],data['summary']['net']),(day,added-2))
                                self.assertEqual({r['day'] for r in data['entries']},{day})
                                self.assertEqual(sum(data['summary']['trends']['added']),added)
                            else:
                                self.assertEqual(data['leaders'][0][metric],added if metric=='added' else 2)
                        if metric=='added' and period=='today':
                            params = dict(month='',viewer='',viewer_ref=private['leaders'][0]['viewer_ref'],
                                          filter_by='added',before=None,timezone=zone,**private['dates'])
                            rows = self.post_guide('studio/activity',params)
                            self.assertEqual(rows['timezone'],zone)
                            self.assertEqual(sum(r['amount'] for r in rows['entries']),added)
        # Missing or newer timezone data falls back without changing the channel setting.
        for suffix in ('','&timezone=Unknown%2FCity'):
            data = json.loads(self.call(api+'?metric=activity&period=all'+suffix)[1])
            self.assertEqual(data['timezone'],'America/Los_Angeles')
        for bad in ('../UTC','A'*101,'', 'A//B'):
            self.assertEqual(self.call(api+'?'+urlencode(dict(timezone=bad)))[0],400)
        self.post_guide('studio/leaderboard',dict(query,timezone=['UTC']),400)

    def test_daily_and_weekly_leaderboards_match_activity_across_dst(self):
        # Sunday in Los Angeles, already Monday in UTC. The spring week lasts 167 hours.
        now = datetime.fromisoformat('2026-03-09T06:59:59+00:00')
        with self.store.connection() as db:
            db.execute("INSERT OR REPLACE INTO broadcaster_rep_limits VALUES ('11',100,'America/Los_Angeles')")
            for i, (stamp, amount) in enumerate([
                ('2026-03-02T07:59:59',100), ('2026-03-02T08:00:00',5),
                ('2026-03-08T07:59:59',-3), ('2026-03-08T08:00:00',2),
                ('2026-03-09T06:59:59',-1), ('2026-03-09T07:00:00',200),
            ]):
                created = datetime.fromisoformat(stamp+'+00:00').timestamp()
                self.store.insert_event_receipt(db,'11',str(i),'channel.cheer',amount,created)
                self.store.record_support_viewer(db,'11',str(i),'Cat')
        with patch('squat_capture.cloud.leaderboard.datetime') as clock:
            clock.now.side_effect = now.astimezone
            for period, dates, added, forgiven in [('today',{'day':'2026-03-08'},2,1),
                                                    ('week',{'week':'2026-03-02'},7,4)]:
                for metric, expected in [('added',added),('forgiven',forgiven)]:
                    query = dict(metric=metric,period=period,search='Cat',offset=0)
                    board = self.post_guide('studio/leaderboard',query)
                    self.assertEqual(board['dates'],dates)
                    person, = board['leaders']
                    self.assertEqual(person[metric],expected)
                    params = dict(month='',viewer='',filter_by=metric,before=None,
                                  viewer_ref=person['viewer_ref'],**dates)
                    rows = self.post_guide('studio/activity',params)['entries']
                    self.assertEqual(abs(sum(row['amount'] for row in rows)),expected)
        self.post_guide('studio/activity',dict(params,week='2026-03-03'),400)
        self.post_guide('studio/activity',dict(params,day='2026-03-02'),400)

    def production(self, public=True):
        self.settings = Settings('https://app.example.test', 'client', 'secret', self.key.decode(),
                                 str(self.store.path), allowed_users='11, 77', community_owner_id='11',
                                 public_registration=public)
        self.server.RequestHandlerClass = make_handler(self.settings, self.store, self.oauth)

    def twitch_callback(self, uid, expected=None, pending=None):
        state, binding = pending or self.store.start_oauth()
        self.oauth.exchange.return_value = ({'user_id':uid, 'login':'user'+uid}, {'access_token':'TEST'})
        status, _, headers = self.call('/auth/callback?code=test&state='+state,
                                       headers={'Cookie':'__Host-sc_oauth='+binding})
        cookies = [v for k, v in headers if k == 'Set-Cookie' and v.startswith('__Host-sc_session=')]
        if expected == 403:
            self.assertEqual(status, 403)
        else:
            self.assertEqual((status, dict(headers)['Location']), (303, expected or '/'))
        if expected is not None:
            self.assertFalse(cookies)
            return
        self.assertEqual(len(cookies), 1)
        return cookies[0].split(';')[0].split('=', 1)[1]

    def test_year_leaders_resolve_twitch_profiles_without_exposing_ids(self):
        self.store.receive_event('11','channel.subscribe','new',{
            'broadcaster_user_id':'11','user_id':'33333','user_name':'Cat','is_gift':False})
        avatars = Mock(return_value={'33333':'https://example.com/cat.png'})
        year = datetime.now(timezone.utc).year
        leader, = year_in_review(self.store.connection, '11',year,avatars=avatars)['leaders']
        avatars.assert_called_once_with('11',{'33333'})
        self.assertEqual((leader['viewer'], leader['added']), ('Cat', 5))
        self.assertTrue(leader['twitch'])
        self.assertEqual(leader['avatar'],'https://example.com/cat.png')
        self.assertNotIn('twitch:33333',str(leader))
        self.assertNotIn('33333',leader.values())
        self.assertTrue(leader['viewer_ref'])

    def test_heatmap_sums_local_days_including_leap_day_and_repeated_hour(self):
        with self.store.connection() as db:
            db.execute("INSERT OR REPLACE INTO broadcaster_rep_limits VALUES ('11',100,'America/Los_Angeles')")
            for stamp, reps in [('2024-03-01T07:59:59',3),('2024-03-01T08:00:00',2),
                                ('2024-11-03T08:30:00',5),('2024-11-03T09:30:00',7)]:
                utc = datetime.fromisoformat(stamp).replace(tzinfo=timezone.utc)
                db.execute("INSERT INTO broadcaster_rep_log(user_id,recorded,reps) VALUES ('11',?,?)", (utc.timestamp(),reps))
            db.execute("INSERT INTO event_receipts VALUES ('11','gift','gift',10,?)",(utc.timestamp(),))
        report = self.post_guide('studio/history', {'year':2024})
        self.assertEqual(report['daily'], {'2024-02-29':3,'2024-03-01':2,'2024-11-03':12})
        self.assertEqual(sum(report['daily'].values()),report['completed'])
        self.assertEqual(report['months'][10]['completed'],12)
        self.assertEqual(self.post_guide('studio/history', {'year':2024}, account=self.b)['daily'],{})

    def test_history_years_are_channel_local_and_match_month_activity(self):
        def history(year, account=None):
            status, data, _ = self.call('/api/studio/history', 'POST', account or self.a, {'year':year})
            self.assertEqual(status, 200)
            return json.loads(data)

        self.assertEqual(history(2026)['years'], [])
        self.assertEqual(self.call('/api/studio/history', 'POST', self.a, {'year':0})[0], 400)
        midnight = datetime(2027, 1, 1, 8, tzinfo=timezone.utc).timestamp()
        with self.store.connection() as db:
            db.execute("INSERT OR REPLACE INTO broadcaster_rep_limits VALUES ('11',100,'America/Los_Angeles')")
            db.execute("INSERT INTO broadcaster_rep_log(user_id,recorded,reps) VALUES ('11',?,1)", (midnight - .5,))
            db.execute("INSERT INTO broadcaster_rep_log(user_id,recorded,reps) VALUES ('11',?,128)", (midnight,))
            db.execute("INSERT INTO event_receipts VALUES ('11','fries','fries',-1,?)",
                       (datetime(2024, 3, 1, 1, tzinfo=timezone.utc).timestamp(),))
            db.execute("INSERT INTO event_receipts VALUES ('11','noop','noop',0,?)",
                       (datetime(2025, 4, 1, tzinfo=timezone.utc).timestamp(),))
            db.execute("INSERT INTO stream_sessions(user_id,stream_id,started) VALUES ('11','s','2024-01-01T00:00:00Z')")
        a = history(2026)
        self.assertEqual(a['years'], [2027,2026,2024,2023])
        self.assertEqual(a['months'][11]['completed'], 1)
        self.assertEqual(history(2027)['months'][0]['completed'], 128)
        self.assertEqual(history(2024)['months'][1]['forgiven'], 1)
        self.assertEqual(history(2023)['months'][11]['streams'], 1)
        self.assertEqual(history(2026, account=self.b)['years'], [])

    def test_public_signup_isolates_channels(self):
        self.production()
        self.assertIn(b'data-registration="open"', self.call('/')[1])
        self.store.set_owed('11', 631)
        owner_overlay = self.store.rotate_overlay('11')
        friend = self.twitch_callback('33')
        data = json.loads(self.call('/api/me', token=friend)[1])
        self.assertEqual((data['user']['id'], data['user']['owed']), ('33', 0))
        self.assertTrue(data['onboarding_pending'])
        self.assertFalse(data['events_available'])
        self.assertNotIn('public_registration', data)
        self.assertEqual(self.call('/api/owed', 'POST', friend, {'owed':7})[0], 200)
        rules = dict(reward_id='friend',reward_reps=1,sub_reps=3,gift_reps=5,bits_unit=100,bits_reps=1)
        self.assertEqual(self.reward_post('/api/rules', friend, rules)[0], 200)
        self.assertEqual(self.store.rules('11')['reward_id'], '')
        self.assertEqual(self.store.rules('33')['reward_id'], 'friend')
        self.assertEqual(self.call('/api/overlay/rotate', 'POST', friend, {})[0], 200)
        friend_url = json.loads(self.call('/api/me', token=friend)[1])['overlay_link']['url']
        self.assertEqual(json.loads(self.call('/api'+urlsplit(friend_url).path)[1])['owed'], 7)
        self.assertEqual(json.loads(self.call('/api/overlay/'+owner_overlay)[1])['owed'], 631)

    def test_registration_control_requires_owner_and_csrf(self):
        self.production()
        path = '/api/registration'
        self.assertTrue(json.loads(self.call('/api/me', token=self.a)[1])['public_registration'])
        self.assertIn(b'Public registration', self.call('/account', token=self.a)[1])
        viewer = self.store.login({'user_id':'11','login':'alice'}, {}, role='viewer')
        for token in (self.b, viewer, self.twitch_callback('77')):
            self.assertEqual(self.call(path, 'POST', token, {'enabled':False})[0], 403)
        self.assertEqual(self.call(path, 'POST', self.a, {'enabled':False}, {'X-CSRF-Token':''})[0], 403)
        for payload in ({'enabled':'false'}, {'enabled':0}, {'enabled':False,'user_id':'11'}):
            self.assertEqual(self.call(path, 'POST', self.a, payload)[0], 400)
        self.assertTrue(self.store.registration_open())

    def test_pause_survives_restart_and_only_stops_new_broadcasters(self):
        self.production()
        pending = self.store.start_oauth()
        self.twitch_callback('33')
        self.store.set_owed('33', 12)
        self.assertEqual(self.call('/api/registration', 'POST', self.a, {'enabled':False})[0], 200)
        self.store = Store(self.store.path, self.key)
        self.production()
        self.assertIn(b'New registrations are paused', self.call('/')[1])
        self.twitch_callback('44', '/', pending)
        with self.assertRaises(ValueError):
            self.store.profile('44')
        self.store.login({'user_id':'55','login':'viewer'}, {}, role='viewer')
        self.twitch_callback('55', '/')
        self.assertNotIn('55', self.store.credential_users())
        self.twitch_callback('77')
        self.twitch_callback('33')
        self.assertEqual(self.store.profile('33')['owed'], 12)
        self.store.delete_account('33')
        self.twitch_callback('33', '/')
        self.assertEqual(self.call('/api/registration', 'POST', self.a, {'enabled':True})[0], 200)
        self.twitch_callback('44')
        self.assertNotIn(b'New registrations are paused', self.call('/')[1])

    def test_invite_only_by_default(self):
        self.production(public=False)
        self.twitch_callback('33', 403)
        self.twitch_callback('22', 403)
        self.twitch_callback('11')
        self.assertNotIn('public_registration', json.loads(self.call('/api/me', token=self.a)[1]))
        self.assertEqual(self.call('/api/registration', 'POST', self.a, {'enabled':True})[0], 403)
        with self.assertRaises(ValueError):
            Settings('https://app.example.test','client','secret',self.key.decode(),str(self.store.path),
                     public_registration=True)

    def test_login_required_and_no_local_endpoints(self):
        self.assertEqual(self.call('/api/me')[0],401)
        self.assertEqual(self.call('/api/owed','POST',body={'owed':4})[0],401)
        for path in ('/api/settings','/squat-progress','/static/../config.json','/assets/../server.py'):
            self.assertEqual(self.call(path)[0],404)

    def test_counters_isolated_and_body_cannot_choose_user(self):
        self.assertEqual(self.call('/api/owed','POST',self.a,{'owed':42})[0],200)
        self.assertEqual(self.store.profile('11')['owed'],42)
        self.assertEqual(self.store.profile('22')['owed'],0)
        self.assertEqual(self.call('/api/owed','POST',self.a,{'owed':9,'user_id':'22'})[0],400)
        self.assertEqual(json.loads(self.call('/api/me?user_id=22',token=self.a)[1])['user']['id'],'11')

    def test_csrf_and_origin_required(self):
        for headers in ({'Origin':'https://evil.invalid'},{'Origin':''},{'X-CSRF-Token':''}):
            self.assertEqual(self.call('/api/owed','POST',self.a,{'owed':9},headers)[0],403)
        self.assertEqual(self.store.profile('11')['owed'],0)

    def test_registered_command_uses_http_guards_and_shared_credit_transaction(self):
        path = '/api/test-credit'
        payload = {'event_id': 'batch-1'}
        self.assertEqual(self.call(path, 'POST', body=payload)[0], 401)
        viewer = self.store.login({'user_id':'33', 'login':'viewer'}, {}, role='viewer')
        self.assertEqual(self.call(path, 'POST', viewer, payload)[0], 403)
        self.assertEqual(self.call(path, 'POST', self.a, payload, {'X-CSRF-Token':''})[0], 403)
        self.assertEqual(self.call(path, 'POST', self.a, {**payload, 'amount':99})[0], 400)
        status, raw, _ = self.call(path, 'POST', self.a, {'event_id':'blocked'})
        self.assertEqual((status, json.loads(raw)), (409, {'error':'Credit is unavailable'}))
        self.store.set_owed('11', 1_000_000_000)
        self.assertEqual(self.call(path, 'POST', self.a, payload)[0], 400)
        self.store.set_owed('11', 0)
        status, raw, _ = self.call(path, 'POST', self.a, payload)
        self.assertEqual((status, json.loads(raw)), (200, {'credited':True}))
        status, raw, _ = self.call(path, 'POST', self.a, payload)
        self.assertEqual((status, json.loads(raw)), (200, {'credited':False}))
        self.assertEqual(self.store.profile('11')['owed'], 3)
        self.assertEqual(self.store.profile('22')['owed'], 0)

    def test_onboarding_is_per_account_and_does_not_change_counters(self):
        self.store.set_owed('11', 42)
        def pending(token):
            return json.loads(self.call('/api/me', token=token)[1])['onboarding_pending']

        self.assertTrue(pending(self.a))
        self.assertEqual(self.call('/api/onboarding/finish', 'POST', self.a, {}, {'X-CSRF-Token':''})[0], 403)
        self.assertEqual(self.call('/api/onboarding/finish', 'POST', self.a, {'user_id':'22'})[0], 400)
        self.assertEqual(self.call('/api/onboarding/finish', 'POST', self.a, {})[0], 200)
        self.assertEqual(self.call('/api/onboarding/finish', 'POST', self.a, {})[0], 200)
        self.assertFalse(pending(self.a))
        self.assertTrue(pending(self.b))
        again = self.store.login({'user_id':'11','login':'alice'}, {'access_token':'test'})
        self.assertFalse(pending(again))
        self.assertEqual((self.store.profile('11')['owed'], self.store.profile('11')['lifetime']), (42, 0))
        self.assertFalse(self.store.queue('11'))

    def reward_post(self, path, token, values, headers=None):
        revision = json.loads(self.call('/api/me', token=token)[1])['rules_revision']
        return self.call(path, 'POST', token, dict(values, rules_revision=revision), headers)

    def test_stale_reward_edit_cannot_overwrite_quick_changes(self):
        self.store.save_rules('11', {**self.store.rules('11'), 'gift_reps': 3})
        initial = json.loads(self.call('/api/me', token=self.a)[1])
        revision = initial['rules_revision']
        quick = {'amounts': {'gift_reps': 5}, 'rules_revision': revision}
        self.assertEqual(self.call('/api/reward-rates', 'POST', self.b, quick)[0], 409)
        self.store.set_owed('11', 42)
        self.assertEqual(self.call('/api/reward-rates', 'POST', self.a, quick)[0], 200)
        stale = {**initial['rules'], 'reward_daily_limit': 7, 'rules_revision': revision}
        status, body, _ = self.call('/api/rules', 'POST', self.a, stale)
        self.assertEqual((status, json.loads(body)['code']), (409, 'rules_conflict'))
        self.assertEqual(self.call('/api/rules', 'POST', self.a, initial['rules'])[0], 409)
        self.assertEqual(self.store.rules('11'), {**initial['rules'], 'gift_reps': 5})
        self.assertEqual(self.store.profile('11')['owed'], 42)

    def test_full_save_invalidates_quick_and_tip_edits(self):
        initial = json.loads(self.call('/api/me', token=self.a)[1])
        revision = initial['rules_revision']
        status, body, _ = self.call('/api/rules', 'POST', self.a, {
            **initial['rules'], 'gift_reps': 78, 'rules_revision': revision})
        self.assertEqual(status, 200)
        self.assertNotEqual(json.loads(body)['rules_revision'], revision)
        self.assertEqual(self.call('/api/reward-rates', 'POST', self.a,
            {'amounts': {'gift_reps': 6}, 'rules_revision': revision})[0], 409)
        self.assertEqual(self.call('/api/donations', 'POST', self.a,
            {'settings': {}, 'source': 'streamlabs', 'rules_revision': revision})[0], 409)
        self.assertEqual(self.store.rules('11')['gift_reps'], 78)

    def test_reward_assets_and_unbuilt_editor(self):
        for path in ('api.js', 'legacyRewards.js', 'rewardDraft.mjs', 'rewardRules.js', 'rewardRules.css', 'activity.css', 'leaderboard.css', 'wrapped.css'):
            self.assertEqual(self.call('/assets/' + path)[0], 200)
        with patch('squat_capture.cloud.server.REACT_ENTRY') as entry:
            for built in (False, True):
                entry.is_file.return_value = built
                body = self.call('/dashboard/settings/rewards', token=self.a)[1]
                self.assertEqual(b'data-legacy-rewards' in body, not built)

    def test_simultaneous_reward_edits_have_one_winner(self):
        from concurrent.futures import ThreadPoolExecutor
        revision = json.loads(self.call('/api/me', token=self.a)[1])['rules_revision']
        def change(value):
            return self.call('/api/reward-rates', 'POST', self.a,
                             {'rules_revision': revision, 'amounts': {'gift_reps': value}})[0]
        with ThreadPoolExecutor(max_workers=2) as pool:
            self.assertEqual(sorted(pool.map(change, [91, 92])), [200, 409])
        self.assertIn(self.store.rules('11')['gift_reps'], [91, 92])

    def test_rules_api_uses_session_owner(self):
        values = dict(reward_id='r1',reward_reps=12,sub_reps=5,gift_reps=6,bits_unit=100,bits_reps=1)
        self.assertEqual(self.reward_post('/api/rules', self.a,values)[0],200)
        self.assertEqual(self.store.rules('11')['reward_id'],'r1')
        self.assertEqual(self.store.rules('22')['reward_id'],'')
        self.assertEqual(self.reward_post('/api/rules', self.a,{**values,'user_id':'22'})[0],400)
        self.assertEqual(self.reward_post('/api/rules', self.a,values,{'X-CSRF-Token':''})[0],403)
        data = json.loads(self.call('/api/me',token=self.a)[1])
        self.assertEqual(data['rules']['sub_reps'],5)
        self.assertEqual(data['queue'],[])
        self.assertFalse(data['event_listener']['enabled'])
        self.assertFalse(data['events_available'])

    def test_bonus_and_tip_rate_changes_are_atomic(self):
        from squat_capture.cloud.donations import Donations
        repo = Donations(self.store)
        repo.save('11', 'streamlabs', dict(enabled=True, currency='USD', unit='1', squats=2,
                  token='test-socket', channel='', clear_token=False))
        rate = dict(rate_enabled=True, currency='USD', unit='0.10', squats=2)
        bonus = dict(kind='streamlabs', unit='0.30', reps=3, enabled=True)
        values = {**self.store.rules('11'), 'trigger_mode':'paid', 'bonuses':[bonus],
                  'tip_rates':{'streamlabs':rate}}
        status, body, _ = self.reward_post('/api/rules', self.a,values)
        self.assertEqual(status, 200)
        self.assertNotIn(b'test-socket', body)
        revision, config = repo.read('11','streamlabs')
        self.assertEqual(config['token'], 'test-socket')
        self.assertTrue(repo.receive('11','streamlabs',revision,'id1','0.60','USD'))
        self.assertFalse(repo.receive('11','streamlabs',revision,'id1','0.60','USD'))
        self.assertEqual(self.store.profile('11')['owed'], 18)
        for patch in ({'bonuses':[{**bonus,'kind':'sub'}]}, {'bonuses':[{**bonus,'unit':'NaN'}]},
                      {'bonuses':[bonus]*33}, {'tip_rates':{'streamlabs':{**rate,'currency':'EUR'}}}):
            self.assertEqual(self.reward_post('/api/rules', self.a,{**values,'gift_unit':3,**patch})[0], 400)
            self.assertEqual(self.store.rules('11')['gift_unit'], 1)
        rate['rate_enabled'] = False
        self.assertEqual(self.reward_post('/api/rules', self.a,values)[0], 200)
        revision, config = repo.read('11','streamlabs')
        self.assertTrue(config['enabled'])
        self.assertTrue(repo.receive('11','streamlabs',revision,'id2','0.30','USD'))
        self.assertEqual(self.store.profile('11')['owed'], 21)

    def test_quick_edit_zero_pauses_only_the_selected_bits_tier(self):
        original = self.store.rules('11')
        response = self.reward_post('/api/reward-rates', self.a, {'amounts': {'bits_reps': 0}})
        self.assertEqual(response[0], 200)
        updated = json.loads(self.call('/api/me', token=self.a)[1])['rules']
        self.assertEqual(updated, {**original, 'bits_enabled':False})
        self.store.receive_event('11', 'channel.cheer', 'large', {'broadcaster_user_id':'11', 'bits':1500})
        self.assertEqual(self.store.profile('11')['owed'], 30)
        self.assertEqual(self.reward_post('/api/reward-rates', self.a, {'amounts': {'gift_reps': False}})[0], 400)

    def test_quick_reward_edit_preserves_bindings_and_rolls_back_together(self):
        original = self.store.save_rules('11', {
            **self.store.rules('11'), 'trigger_mode': 'paid', 'reward_id': 'squats',
            'fries_reward_id': 'fries', 'reward_daily_limit': 5,
        })
        settings = {'enabled': True, 'unit': '5', 'currency': 'USD', 'squats': 7,
                    'token': 'TEST-DONATION-TOKEN', 'channel': '', 'clear_token': False}
        from squat_capture.cloud.donations import Donations
        self.assertEqual(self.reward_post('/api/donations', self.a,
                                   {'source': 'streamlabs', 'settings': settings})[0], 400)
        Donations(self.store).save('11', 'streamlabs', settings)
        self.store.set_owed('11', 42)
        response = self.reward_post('/api/reward-rates', self.a,
                             {'amounts': {'sub_reps': 3, 'streamlabs': 9}})
        self.assertEqual(response[0], 200)
        self.assertEqual(self.store.rules('11'), {**original, 'sub_reps': 3})
        self.assertEqual(self.store.profile('11')['owed'], 42)
        self.assertEqual(self.reward_post('/api/reward-rates', self.a,
                                   {'amounts': {'sub_reps': 4, 'streamlabs': 0}})[0], 400)
        self.assertEqual(self.store.rules('11')['sub_reps'], 3)
        _, raw, _ = self.call('/api/me', token=self.a)
        integration = json.loads(raw)['donations']['streamlabs']
        self.assertEqual((integration['squats'], integration['unit'], integration['token_configured']), (9, '5', True))

    def configure_streamlabs(self):
        self.settings = replace(self.settings, streamlabs_client_id='sl-client', streamlabs_client_secret='sl-secret')
        self.server.RequestHandlerClass = make_handler(self.settings, self.store, self.oauth)

    def start_streamlabs(self):
        status, raw, _ = self.call('/api/donations/streamlabs/connect', 'POST', self.a, {})
        self.assertEqual(status, 200)
        self.assertNotIn(b'sl-secret', raw)
        url = urlsplit(json.loads(raw)['url'])
        self.assertEqual((url.scheme, url.netloc, url.path), ('https', 'streamlabs.com', '/api/v2.0/authorize'))
        query = parse_qs(url.query)
        self.assertEqual(query['scope'], ['socket.token'])
        self.assertEqual(query['client_id'], ['sl-client'])
        self.assertEqual(query['redirect_uri'], [self.settings.origin + '/auth/streamlabs/callback'])
        return '/auth/streamlabs/callback?state=' + query['state'][0]

    def test_streamlabs_availability_and_permissions(self):
        path = '/api/donations/streamlabs/connect'
        self.assertEqual(self.call(path,'POST',self.a,{})[0], 503)
        self.assertFalse(json.loads(self.call('/api/me',token=self.a)[1])['streamlabs_connect_available'])
        self.configure_streamlabs()
        self.assertEqual(self.call('/assets/resourceProvider/donations.js')[0], 200)
        self.assertEqual(self.call(path,'POST',None,{})[0], 401)
        viewer = self.store.login({'user_id':'33','login':'viewer'}, {}, role='viewer')
        self.assertEqual(self.call(path,'POST',viewer,{})[0], 403)
        self.assertEqual(self.call(path,'POST',self.a,{}, {'X-CSRF-Token':'wrong'})[0], 403)
        self.assertEqual(self.call(path,'POST',self.a,{'user_id':'22'})[0], 400)

    @patch('squat_capture.cloud.streamlabs_oauth.requests')
    def test_streamlabs_link_tips_and_disconnect(self, api):
        from squat_capture.cloud.donations import Donations
        from squat_capture.cloud.donation_workers import TenantSupport
        self.configure_streamlabs()
        repo = Donations(self.store)
        self.store.set_owed('11', 20)
        repo.save('11','streamlabs',dict(enabled=False, unit='2.50', currency='EUR', squats=3,
                                         token='', channel='', clear_token=False))
        callback = self.start_streamlabs() + '&code=PRIVATE-CODE'
        self.assertEqual(dict(self.call(callback,token=self.b)[2])['Location'], '/dashboard/settings/donations?streamlabs=invalid')
        api.post.assert_not_called()
        api.post.return_value.status_code = api.get.return_value.status_code = 200
        api.post.return_value.json.return_value = {'access_token':'PRIVATE-ACCESS', 'refresh_token':'PRIVATE-REFRESH'}
        api.get.return_value.json.side_effect = [{'twitch': {'id': '11'}}, {'socket_token':'PRIVATE-SOCKET'}]
        status, raw, headers = self.call(callback,token=self.a)
        self.assertEqual(status,303)
        self.assertEqual(dict(headers)['Location'], '/dashboard/settings/donations?streamlabs=linked')
        self.assertNotIn(b'PRIVATE',raw)
        self.assertEqual(api.post.call_args.kwargs['data']['code'],'PRIVATE-CODE')
        self.assertEqual(api.get.call_args.kwargs['headers']['Authorization'],'Bearer PRIVATE-ACCESS')
        self.assertEqual(dict(self.call(callback,token=self.a)[2])['Location'], '/dashboard/settings/donations?streamlabs=invalid')
        api.post.assert_called_once()
        raw = self.call('/api/me',token=self.a)[1]
        self.assertNotIn(b'PRIVATE',raw)
        self.assertNotIn(b'sl-secret',raw)
        self.assertTrue(json.loads(raw)['streamlabs_connect_available'])
        self.assertFalse(repo.public('22')['streamlabs']['token_configured'])
        revision, config = repo.read('11','streamlabs')
        self.assertNotIn(b'PRIVATE',revision)
        self.assertEqual(config, dict(enabled=False, unit='2.50', currency='EUR', squats=3,
                                      token='PRIVATE-SOCKET', channel=''))
        self.assertEqual(self.store.profile('11')['owed'],20)
        self.assertFalse(repo.receive('11','streamlabs',revision,'paused','5','EUR'))
        self.assertEqual(self.reward_post('/api/donations', self.a, {'source':'streamlabs',
            'settings':dict(config, enabled=True, token='', clear_token=False)})[0], 200)
        revision, config = repo.read('11','streamlabs')
        worker = TenantSupport(repo,'11','streamlabs',revision,config)
        tip = {'type':'donation','message':[{'id':42,'amount':'5','currency':'EUR','name':'Ada'}]}
        worker.streamlabs({**tip, 'type':'subscription'})
        worker.streamlabs({**tip, 'type':'bits', 'for':'twitch_account'})
        self.assertEqual(self.store.profile('11')['owed'],20)
        worker.streamlabs(tip)
        worker.streamlabs(tip)
        self.assertEqual(self.store.profile('11')['owed'],26)
        status, raw, _ = self.call('/api/donations/disconnect','POST',self.a,{'source':'streamlabs'})
        self.assertEqual(status,200)
        self.assertFalse(json.loads(raw)['donations']['streamlabs']['token_configured'])
        worker.streamlabs({'type':'donation','message':[dict(tip['message'][0], id=43)]})
        self.assertEqual(self.store.profile('11')['owed'],26)
        self.assertEqual(self.store.profile('22')['owed'],0)
        self.assertEqual(repo.read('11','streamlabs')[1],dict(config, enabled=False, token=''))

    @patch('squat_capture.cloud.streamlabs_oauth.requests')
    def test_streamlabs_wrong_account_never_fetches_socket(self, api):
        self.configure_streamlabs()
        api.post.return_value.status_code = api.get.return_value.status_code = 200
        api.post.return_value.json.return_value = {'access_token':'LOCAL'}
        for profile in ({'twitch':{'id':'22'}}, {'streamlabs':{'id':'11'}}, {'twitch':None}):
            api.get.return_value.json.return_value = profile
            response = self.call(self.start_streamlabs()+'&code=LOCAL',token=self.a)
            self.assertTrue(dict(response[2])['Location'].endswith('streamlabs=mismatch'))
            self.assertTrue(api.get.call_args.args[0].endswith('/user'))
        self.assertEqual(api.get.call_count,3)
        self.assertFalse(json.loads(self.call('/api/me',token=self.a)[1])['donations']['streamlabs']['token_configured'])

    @patch('squat_capture.cloud.streamlabs_oauth.requests.post')
    def test_streamlabs_denied_failed_and_stale_callbacks(self, post):
        from squat_capture.cloud.donations import Donations
        self.configure_streamlabs()
        repo = Donations(self.store)
        repo.save('11','streamlabs',dict(enabled=True,unit='1',currency='USD',squats=1,
                                         token='original',channel='',clear_token=False))
        prior = repo.read('11','streamlabs')
        callback = self.start_streamlabs()
        def result(path):
            return dict(self.call(path,token=self.a)[2])['Location']
        self.assertEqual(result(callback+'&error=access_denied'),'/dashboard/settings/donations?streamlabs=cancelled')
        self.assertEqual(result(callback+'&code=again'),'/dashboard/settings/donations?streamlabs=invalid')
        callback = self.start_streamlabs()
        with self.store.connection() as db:
            db.execute('UPDATE oauth_states SET expires=0')
        self.assertEqual(result(callback+'&code=expired'),'/dashboard/settings/donations?streamlabs=invalid')
        post.assert_not_called()
        post.return_value.status_code = 401
        self.assertEqual(result(self.start_streamlabs()+'&code=bad'),'/dashboard/settings/donations?streamlabs=failed')
        self.assertEqual(prior,repo.read('11','streamlabs'))
        callback = self.start_streamlabs()
        repo.disconnect('11','streamlabs')
        self.assertEqual(result(callback+'&code=old'),'/dashboard/settings/donations?streamlabs=invalid')
        post.assert_called_once()
        self.assertFalse(repo.public('11')['streamlabs']['token_configured'])

    def test_listener_requires_server_opt_in_and_session_owner(self):
        self.assertEqual(self.call('/api/listener','POST',self.a,{'enabled':True})[0],409)
        self.store.enable_listener('11',True)
        self.store.enable_listener('22',True)
        self.assertEqual(self.call('/api/listener','POST',self.a,{'enabled':False})[0],200)
        self.assertFalse(self.store.listener('11')['enabled'])
        self.assertTrue(self.store.listener('22')['enabled'])
        self.assertEqual(self.call('/api/listener','POST',self.a,{'enabled':0})[0],400)
        self.assertEqual(self.call('/api/listener','POST',self.a,{'enabled':False,'user_id':'22'})[0],400)

    def event_service(self):
        from dataclasses import replace
        from squat_capture.cloud.twitch_data import TwitchData
        self.production()
        self.settings = replace(self.settings, enable_events=True, eventsub_secret='s'*40)
        self.oauth.authorize_url.side_effect = TwitchOAuth('client', 'secret', self.settings.origin+'/auth/callback').authorize_url
        tokens = Mock()
        tokens.check.return_value = 'connected'
        data = TwitchData(self.store, tokens, 'client')
        data.refresh_avatar = Mock()
        self.server.RequestHandlerClass = make_handler(self.settings, self.store, self.oauth, tokens, data)
        return tokens

    def test_leaderboard_inspector_assets(self):
        for suffix, mime, animated in (('.webp','image/webp',True), ('.gif','image/gif',True),
                                       ('-still.gif','image/gif',False)):
            with self.subTest(suffix=suffix):
                status, body, headers = self.call('/assets/Exerfries-Squat-Inspector'+suffix)
                self.assertEqual(status,200)
                self.assertEqual(dict(headers)['Content-Type'],mime)
                if mime == 'image/webp':
                    self.assertIn(b'ANIM',body)
                    self.assertGreater(body.count(b'ANMF'),1)
                else:
                    self.assertTrue(body.startswith(b'GIF89a'))
                    self.assertEqual(b'NETSCAPE2.0' in body, animated)
                    self.assertEqual(body.count(b'\x21\xf9\x04') > 1, animated)

    def test_setup_mascot_assets(self):
        for name in ('radio-idle.webp','radio-connect.webp','radio-idle.png','radio-connected.png',
                     'radio-signal.png','lift-rep.webp','lift-complete.webp','lift-ready0.png',
                     'lift-cheer0.png','lift-blink.png',
                     'counter-idle.webp','counter-idle.png','counter-pairing.webp','counter-pairing.png',
                     'counter-paired.webp','counter-paired.png','counter-retry.webp','counter-retry.png'):
            with self.subTest(asset=name):
                status, data, headers = self.call('/assets/'+name)
                self.assertEqual(status,200)
                self.assertEqual(dict(headers)['Content-Type'], 'image/'+name.split('.')[-1])
                if name.endswith('webp'):
                    self.assertIn(b'ANMF',data)
        self.assertEqual(self.call('/assets/other.webp')[0],404)

    def post_guide(self, path, payload, status=200, *, account=None):
        actual, body, _ = self.call('/api/'+path, 'POST', account or self.a, payload)
        self.assertEqual(actual, status, body)
        return json.loads(body)

    def test_guide_only_confirms_current_overlay_and_remembers_deferral(self):
        self.store.set_owed('11',631)
        self.post_guide('studio/guide',{'action':'invalid'},400)
        self.post_guide('studio/guide',{'action':'next'},409)
        self.store.rotate_overlay('11')
        self.post_guide('studio/guide',{'action':'next'})
        self.post_guide('studio/guide',{'action':'later'})
        studio = self.store.guide_state
        self.assertTrue(studio('11')['deferred'])
        self.assertTrue(studio('11')['overlay_confirmed'])
        self.assertFalse(studio('22')['overlay_confirmed'])
        self.assertIsNone(studio('22')['deferred'])
        self.post_guide('studio/guide',{'action':'resume'})
        self.assertFalse(studio('11')['deferred'])
        self.assertTrue(studio('11')['overlay_confirmed'])
        self.store.rotate_overlay('11')
        self.assertFalse(studio('11')['overlay_confirmed'])
        self.assertEqual(self.store.profile('11')['owed'],631)
        self.assertFalse(self.store.listener('11')['enabled'])

    def test_pausing_a_working_listener_keeps_completed_setup(self):
        self.store.rotate_overlay('11')
        self.post_guide('studio/guide',{'action':'next'})
        self.store.enable_listener('11',True)
        self.store.enable_listener('11',False)
        self.assertFalse(self.store.guide_state('11')['setup'])
        self.store.enable_listener('11',True)
        self.store.listener_message('11','listening')
        self.post_guide('listener',{'enabled':False})
        self.assertFalse(self.store.listener('11')['enabled'])
        self.assertTrue(self.store.guide_state('11')['setup'])
        self.assertFalse(self.store.guide_state('22')['setup'])

    def test_guide_uses_event_authorization_and_returns_to_live_control(self):
        self.event_service()
        status, _, headers = self.call('/auth/twitch?events=1&return=setup', token=self.b)
        self.assertEqual(status, 303)
        query = parse_qs(urlsplit(dict(headers)['Location']).query)
        self.assertIn('channel:read:redemptions', query['scope'][0].split())
        cookie = dict(headers)['Set-Cookie'].split(';')[0]
        self.oauth.exchange.return_value = ({'user_id':'22','login':'bob'},
                                            {'access_token':'TEST','scopes':query['scope'][0].split()})
        status, _, headers = self.call('/auth/callback?code=test&state='+query['state'][0], headers={'Cookie':cookie})
        self.assertEqual((status,dict(headers)['Location']), (303,'/'))
        self.assertFalse(self.store.listener('22')['enabled'])

    def test_opt_in_returns_to_rewards_and_plain_login_keeps_channel_grant(self):
        self.event_service()
        self.assertIn(b'id="rewardAuthorize"', self.call('/account', token=self.b)[1])
        permissions = {'channel:read:redemptions', 'channel:read:subscriptions', 'bits:read'}
        status, _, headers = self.call('/auth/twitch?events=1&return=rewards', token=self.b)
        self.assertEqual(status, 303)
        query = parse_qs(urlsplit(dict(headers)['Location']).query)
        self.assertEqual(set(query['scope'][0].split()), permissions)
        cookie = dict(headers)['Set-Cookie'].split(';')[0]
        self.oauth.exchange.return_value = ({'user_id':'22','login':'bob'},
                                            {'access_token':'GRANTED','scopes':sorted(permissions)})
        status, _, headers = self.call('/auth/callback?code=test&state='+query['state'][0], headers={'Cookie':cookie})
        self.assertEqual((status,dict(headers)['Location']), (303,'/dashboard/settings/rewards'))
        self.assertFalse(self.store.listener('22')['enabled'])
        self.assertNotIn('scope', parse_qs(urlsplit(dict(self.call('/auth/twitch')[2])['Location']).query))
        login = self.twitch_callback('22')
        self.assertEqual(self.store.credential_snapshot('22')[1]['access_token'], 'GRANTED')
        self.assertEqual(self.call('/api/listener','POST',login,{'enabled':True})[0],200)
        self.assertTrue(self.store.listener('22')['enabled'])
        self.assertFalse(self.store.listener('11')['enabled'])
        self.assertEqual(self.call('/api/listener','POST',self.a,{'enabled':True})[0],403)
        self.assertFalse(self.store.listener('11')['enabled'])
        self.assertEqual(self.call('/api/listener','POST',login,{'enabled':False})[0],200)
        self.assertEqual(self.store.profile('22')['owed'], 0)

    def test_event_grant_cancellation_and_fixed_return(self):
        self.event_service()
        _, _, headers = self.call('/auth/twitch?events=1&return=https://example.org', token=self.a)
        state = parse_qs(urlsplit(dict(headers)['Location']).query)['state'][0]
        cookie = dict(headers)['Set-Cookie'].split(';')[0] + '; __Host-sc_session='+self.a
        status, _, headers = self.call('/auth/callback?error=access_denied&state='+state, headers={'Cookie':cookie})
        self.assertEqual((status,dict(headers)['Location']), (303,'/dashboard/settings/live-events?authorization=cancelled'))
        self.oauth.exchange.assert_not_called()
        self.assertFalse(self.store.listener('11')['enabled'])
        self.assertEqual(self.call('/auth/callback?code=test&state='+state,headers={'Cookie':cookie})[0],400)

    def test_rewards_errors_and_tenant_isolation(self):
        from urllib.error import HTTPError
        self.assertEqual(json.loads(self.call('/api/rewards', token=self.a)[1])['code'], 'disabled')
        tokens = self.event_service()
        self.assertEqual(self.call('/api/rewards')[0], 401)
        viewer = self.store.login({'user_id':'22','login':'bob'}, {}, role='viewer')
        self.assertEqual(self.call('/api/rewards',token=viewer)[0], 403)
        self.store.login({'user_id':'22','login':'bob'}, {'access_token':'TEST-B','scopes':['channel:read:redemptions']})
        with patch('squat_capture.cloud.twitch_data.json_request',return_value={'data':[]}) as request:
            self.assertEqual(json.loads(self.call('/api/rewards',token=self.a)[1])['code'],'authorize')
            request.assert_not_called()
            self.assertEqual(json.loads(self.call('/api/rewards?broadcaster_id=11',token=self.b)[1]),{'rewards':[]})
            self.assertIn('broadcaster_id=22',request.call_args.args[0])
            for code,status,reason in [(401,403,'reconnect'),(403,403,'ineligible'),(429,429,'limited'),(500,502,'unavailable')]:
                request.side_effect = HTTPError('url',code,'PRIVATE',{},None)
                result, raw, _ = self.call('/api/rewards',token=self.b)
                self.assertEqual((result,json.loads(raw)['code']), (status,reason))
                self.assertNotIn(b'PRIVATE',raw)
            for state,reason in [('reconnect_required','reconnect'),('temporarily_unavailable','unavailable')]:
                tokens.check.return_value = state
                self.assertEqual(json.loads(self.call('/api/rewards',token=self.b)[1])['code'],reason)

    def test_eventsub_disabled_without_server_secret(self):
        self.assertEqual(self.call('/eventsub','POST',body={})[0],503)

    def test_default_usd_tips_count_twice_per_whole_dollar(self):
        from squat_capture.cloud.donations import Donations
        repo = Donations(self.store)
        self.store.set_owed('11', 20)
        for source in ('streamlabs', 'streamelements'):
            _, config = repo.read('11', source)
            self.assertEqual((config['unit'], config['currency'], config['squats']), ('1', 'USD', 2))
            repo.save('11', source, dict(config, enabled=True, token='test', clear_token=False,
                                         channel='room' if source == 'streamelements' else ''))
            revision, _ = repo.read('11', source)
            for key, amount in [('a','1.99'), ('b','0.50'), ('c','5')]:
                for _ in range(2):
                    repo.receive('11', source, revision, key, amount, 'USD')
        self.assertEqual(self.store.profile('11')['owed'], 20 + 2 * (2 + 0 + 10))

    def test_camera_start_pause_and_resume_http(self):
        self.store.set_owed('11', 20)
        def post(path, body, status=200):
            code, raw, _ = self.call('/api/' + path, 'POST', self.a, body)
            self.assertEqual(code, status, raw)
            return json.loads(raw)

        post('daily-reps', dict(limit=100, timezone='UTC'))
        start = dict(request_id='new', page_id='cam', target=10, auto_continue=True, run_id=None, queue_seq=None)
        first = post('capture/begin', start)
        run_id = first['run']['id']
        self.assertEqual(post('capture/begin', start)['lease'], first['lease'])
        post('capture/begin', dict(start, request_id='second'), 409)
        report = dict(run_id=run_id, lease=first['lease'], count=6)
        post('capture/progress', report)
        post('challenge/pause', dict(run_id=run_id))
        post('capture/begin', start, 409)
        resume = dict(start, request_id='resume', target=None, auto_continue=False, run_id=run_id)
        self.assertEqual(self.call('/api/capture/begin', 'POST', self.b, resume)[0], 409)
        resumed = post('capture/begin', resume)
        self.assertEqual([resumed['run'][k] for k in ('id','done','accepted','target','auto_target','status')],
                         [run_id, 6, 6, 10, 10, 'active'])
        self.assertEqual(self.store.profile('11')['owed'], 14)
        post('capture/progress', dict(report, count=7), 409)
        post('capture/progress', dict(report, count=7, lease=resumed['lease']))
        self.assertEqual(self.store.profile('11')['owed'], 13)

    def test_free_capture_donation_and_delete_http(self):
        status,raw,_=self.call('/api/capture/free','POST',self.a,{'request_id':'free','target':2})
        self.assertEqual(status,200);run=json.loads(raw)['challenge']['id']
        self.assertEqual(self.call('/api/capture/end','POST',self.b,{'run_id':run})[0],409)
        self.assertEqual(self.call('/api/capture/end','POST',self.a,{'run_id':run})[0],200)
        values=dict(enabled=False,unit='1',squats=2,currency='USD',token='TEST-PRIVATE-TOKEN',channel='',clear_token=False)
        status,raw,_=self.reward_post('/api/donations', self.a,{'source':'streamlabs','settings':values})
        self.assertEqual(status,400);self.assertNotIn(b'TEST-PRIVATE-TOKEN',raw)
        status,raw,_=self.reward_post('/api/donations', self.a,{'source':'streamlabs','settings':dict(values,token='')})
        self.assertEqual(status,200)
        self.assertEqual(self.call('/api/account/delete','POST',self.a,{'confirm':'no'})[0],400)
        self.assertEqual(self.call('/api/account/delete','POST',self.a,{'confirm':'DELETE'},{'X-CSRF-Token':''})[0],403)
        self.assertEqual(self.call('/api/account/delete','POST',self.a,{'confirm':'DELETE'})[0],200)
        self.assertEqual(self.call('/api/me',token=self.a)[0],401)
        self.assertEqual(self.call('/api/me',token=self.b)[0],200)

    def test_challenge_http_protocol_and_tenant_boundaries(self):
        self.store.save_rules('11',{**self.store.rules('11'),'reward_id':'reward'})
        self.store.receive_event('11','channel.channel_points_custom_reward_redemption.add','redeem',
            {'id':'redeem','broadcaster_user_id':'11','reward':{'id':'reward'}})
        status, raw, _ = self.call('/api/challenge/start','POST',self.a,{'request_id':'start'})
        self.assertEqual(status,200)
        run = json.loads(raw)['challenge']['id']
        self.assertEqual(self.call('/api/capture/claim','POST',self.b,{'run_id':run,'page_id':'page'})[0],409)
        _, raw, _ = self.call('/api/capture/claim','POST',self.a,{'run_id':run,'page_id':'page'})
        lease = json.loads(raw)['lease']
        payload = {'run_id':run,'lease':lease,'count':2}
        self.assertEqual(self.call('/api/capture/progress','POST',self.a,payload,{'X-CSRF-Token':''})[0],403)
        self.assertEqual(self.call('/api/capture/progress','POST',self.a,{**payload,'user_id':'22'})[0],400)
        self.assertEqual(self.call('/api/capture/progress','POST',body=payload)[0],401)
        for _ in range(2):
            self.assertEqual(self.call('/api/capture/progress','POST',self.a,payload)[0],200)
        self.assertEqual(self.store.profile('11')['lifetime'],2)
        self.assertEqual(self.call('/api/challenge/pause','POST',self.a,{'run_id':run})[0],200)
        self.assertEqual(self.call('/api/capture/progress','POST',self.a,{**payload,'count':3})[0],409)
        data = json.loads(self.call('/api/me',token=self.a)[1])
        self.assertEqual(data['challenge']['status'],'paused')
        self.assertNotIn('lease',data['challenge'])

    def test_empty_challenge_returns_actionable_conflict(self):
        status, raw, _ = self.call('/api/challenge/start','POST',self.a,{'request_id':'empty'})
        self.assertEqual(status,409)
        self.assertIn('No queued challenge',json.loads(raw)['error'])

    def test_camera_routes_and_scoped_security_policy(self):
        self.assertEqual(self.call('/camera')[0],303)
        status, body, headers = self.call('/camera',token=self.a)
        self.assertEqual(status,200)
        self.assertIn(b'Start counting',body)
        self.assertIn(b'Hide controls (H)',body)
        self.assertIn(b'Preview without counting',body.split(b'<dialog id="cameraSettings"')[1])
        self.assertNotIn(b'Stream output',body)
        self.assertNotIn(b'Simulate 1 rep',body)
        self.assertIn(b'Camera Studio',body)
        self.assertIn(b'id="account-topbar-root" class="shell react-console"',body)
        self.assertIn(b'src="/assets/react/app.js"',body)
        self.assertIn(b'id="backToLive" href="/" class="account-back"',body)
        self.assertRegex(body, rb'href="/assets/exerfries-logo-[a-f0-9]{10}\.webp"')
        self.assertNotIn(b'class="studio-header"',body)
        self.assertNotIn(b'data-capture-label',body)
        self.assertEqual(self.call('/static/capture/camera.css')[0],200)
        camera_policy = dict(headers)['Content-Security-Policy']
        self.assertIn('wasm-unsafe-eval',camera_policy)
        self.assertIn("img-src 'self' https://static-cdn.jtvnw.net",camera_policy)
        self.assertNotIn("'unsafe-eval'",camera_policy)
        self.assertIn('camera=(self)',dict(headers)['Permissions-Policy'])
        _, _, headers = self.call('/')
        self.assertNotIn('cdn.jsdelivr.net',dict(headers)['Content-Security-Policy'])
        for asset in ('camera.js','capture-core.mjs','pose.mjs','camera.css','viewer.js','viewer-core.mjs','viewer.css'):
            self.assertEqual(self.call('/assets/'+asset)[0],200)
        self.assertEqual(self.call('/assets/../camera.html')[0],404)

    def test_camera_test_runtime_serves_only_known_vision_files(self):
        with tempfile.TemporaryDirectory() as folder, patch('squat_capture.cloud.server.REACT_ENTRY', Path(folder) / 'app.js'):
            vision = Path(folder) / 'vision'
            vision.mkdir()
            for variant in ('', '_nosimd'):
                for ext, mime in [('js', 'text/javascript'), ('wasm', 'application/wasm')]:
                    name = f'vision_wasm{variant}_internal.{ext}'
                    path = '/assets/react/vision/' + name
                    self.assertEqual(self.call(path)[0], 404)
                    (vision / name).write_bytes(b'asset')
                    status, data, headers = self.call(path)
                    self.assertEqual((status, data, dict(headers)['Content-Type']), (200, b'asset', mime))
            (vision / 'other.js').write_bytes(b'private')
            self.assertEqual(self.call('/assets/react/vision/other.js')[0], 404)

    def test_react_console_requires_broadcaster_session(self):
        with patch('squat_capture.cloud.server.REACT_ENTRY') as entry:
            entry.is_file.return_value = True
            self.assertEqual(self.call('/dashboard')[0],303)
            viewer = self.store.login({'user_id':'33','login':'viewer'}, {'access_token':'TEST'}, role='viewer')
            self.assertEqual(self.call('/dashboard',token=viewer)[0],303)
            self.assertIn(b'data-surface="cloud-console"',self.call('/dashboard',token=self.a)[1])
            _, console, headers = self.call('/', token=self.a)
            self.assertIn(b'data-surface="cloud-console"', console)
            self.assertEqual(dict(headers)['Permissions-Policy'], 'camera=(self), microphone=()')
            policy = dict(headers)['Content-Security-Policy']
            self.assertIn("script-src 'self' 'wasm-unsafe-eval';", policy)
            self.assertNotIn('cdn.jsdelivr.net', policy)
            self.assertIn('pose_landmarker_lite.task', policy)
            for token in (None, viewer):
                _, _, headers = self.call('/', token=token)
                self.assertEqual(dict(headers)['Permissions-Policy'], 'camera=(), microphone=()')
                self.assertNotIn('wasm-unsafe-eval', dict(headers)['Content-Security-Policy'])
            self.assertIn(b'<h2>How it works</h2>',self.call('/',token=viewer)[1])
            for path in ('/history?viewer=Alice', '/history/wrapped?year=2025', '/leaderboard?type=feeders',
                         '/streamlabs', '/account', '/dashboard/history?viewer=MelonTart&month=2026-12',
                         '/dashboard/history/wrapped?year=2026', '/dashboard/history/leaderboard?type=rescuers',
                         '/dashboard/streamlabs', '/dashboard/settings', '/dashboard/settings/rewards',
                         '/dashboard/settings/donations', '/dashboard/settings/live-events', '/dashboard/settings/privacy'):
                with self.subTest(path=path):
                    self.assertEqual(self.call(path)[0], 303)
                    self.assertEqual(self.call(path, token=viewer)[0], 303)
                    status, body, headers = self.call(path, token=self.a)
                    self.assertEqual(status, 200)
                    settings = path == '/account' or path.startswith('/dashboard/settings')
                    self.assertIn(b'id="rewardAuthorize"' if settings else b'data-surface="cloud-console"', body)
                    self.assertIn('static-cdn.jtvnw.net', dict(headers)['Content-Security-Policy'])
                    self.assertEqual(dict(headers)['Permissions-Policy'],
                                     'camera=(), microphone=()' if settings else 'camera=(self), microphone=()')
            self.assertEqual(self.call('/dashboard/history/unknown', token=self.a)[0], 404)
            self.assertEqual(self.call('/history/unknown', token=self.a)[0], 404)
            self.assertEqual(self.call('/leaderboard/invalid', token=self.a)[0], 404)

    def test_capture_run_inspection_requires_owner(self):
        self.store.save_rules('11',{**self.store.rules('11'),'reward_id':'reward'})
        self.store.receive_event('11','channel.channel_points_custom_reward_redemption.add','inspect',
            {'id':'inspect','broadcaster_user_id':'11','reward':{'id':'reward'}})
        _, raw, _ = self.call('/api/challenge/start','POST',self.a,{'request_id':'inspect'})
        run = json.loads(raw)['challenge']['id']
        path='/api/capture/run?id='+run
        self.assertEqual(self.call(path)[0],401)
        self.assertEqual(self.call(path,token=self.b)[0],404)
        status, raw, _ = self.call(path,token=self.a)
        self.assertEqual(status,200)
        self.assertNotIn('lease',json.loads(raw)['run'])

    def test_reject_host_and_invalid_numbers(self):
        self.assertEqual(self.call('/',headers={'Host':'evil.invalid'})[0],400)
        for value in (-1,1.2,True,'42',1000000001):
            self.assertEqual(self.call('/api/owed','POST',self.a,{'owed':value})[0],400)

    def test_open_beta_requires_explicit_opt_in(self):
        env = dict(CLOUD_ORIGIN='https://example.com', CLOUD_TWITCH_CLIENT_ID='test',
                   CLOUD_TWITCH_CLIENT_SECRET='test', CLOUD_ENCRYPTION_KEY=self.key.decode())
        for flag, expected in [({}, False), ({'CLOUD_OPEN_BETA':'0'}, False), ({'CLOUD_OPEN_BETA':'1'}, True)]:
            with patch.dict('os.environ', {**env, **flag}, clear=True):
                settings = Settings.from_environment()
                self.assertEqual(settings.open_beta, expected)
                self.assertFalse(settings.events_available)
                self.assertFalse(settings.public_registration)

    def test_beta_switch_is_owner_only_persistent_and_keeps_owner_pro(self):
        from squat_capture.cloud.overlay_design import DEFAULT_THEME
        self.production()
        path = '/api/studio/open-beta'
        def account(token):
            return json.loads(self.call('/api/me',token=token)[1])
        self.assertTrue(account(self.a)['can_manage_beta'])
        self.assertFalse(account(self.b)['can_manage_beta'])
        viewer = self.store.login({'user_id':'11','login':'alice'}, {}, role='viewer')
        for token in (self.b,viewer):
            self.assertEqual(self.call(path,'POST',token,{'enabled':True})[0],403)
        self.assertEqual(self.call(path,'POST',self.a,{'enabled':True},{'X-CSRF-Token':''})[0],403)
        for payload in ({'enabled':1},{'enabled':True,'user_id':'11'}):
            self.assertEqual(self.call(path,'POST',self.a,payload)[0],400)
        self.assertFalse(account(self.b)['plan']['pro'])
        self.assertEqual(self.call(path,'POST',self.a,{'enabled':True})[0],200)
        self.production()
        theme = dict(DEFAULT_THEME,palette='orchid')
        source = '/api/overlay/'+self.store.rotate_overlay('11')
        for token in (self.a,self.b):
            self.assertTrue(account(token)['plan']['open_beta'])
            self.post_guide('studio/theme',{'theme':theme},account=token)
        self.assertEqual(self.call(path,'POST',self.a,{'enabled':False})[0],200)
        self.server.RequestHandlerClass = make_handler(replace(self.settings,open_beta=True), self.store, self.oauth)
        self.assertEqual(account(self.a)['plan'],{'pro':True,'open_beta':False})
        self.assertEqual(json.loads(self.call(source)[1])['theme'],theme)
        self.assertFalse(account(self.b)['plan']['pro'])
        self.post_guide('studio/theme',{'theme':theme},409,account=self.b)
        self.assertIn(b'class="ef-beta-banner" hidden',self.call('/')[1])
        self.assertEqual(self.call(path,'POST',self.a,{'enabled':True})[0],200)
        self.assertEqual(account(self.b)['studio']['theme'],theme)
        self.assertFalse(account(self.a)['desktop']['enabled'])
        self.assertFalse(account(self.b)['desktop']['enabled'])

    def test_open_beta_access_is_temporary_and_preserves_memberships(self):
        from squat_capture.cloud.overlay_design import DEFAULT_THEME

        def beta(enabled):
            self.server.RequestHandlerClass = make_handler(
                replace(self.settings, open_beta=enabled, community_owner_id='77'), self.store, self.oauth)

        def read(path='/api/me?overlay=1', token=self.a):
            status, raw, _ = self.call(path, token=token)
            self.assertEqual(status, 200, raw)
            return json.loads(raw)

        with self.store.connection() as db:
            db.execute("INSERT INTO memberships(user_id, granted) VALUES ('22', 1)")
        beta(False)
        owed = self.store.profile('11')['owed']
        self.assertEqual(read()['plan'], {'pro': False, 'open_beta': False})
        self.assertIn(b'class="ef-beta-banner" hidden', self.call('/')[1])
        beta(True)
        self.assertNotIn(b'class="ef-beta-banner" hidden', self.call('/')[1])
        self.assertEqual(read()['plan'], {'pro': True, 'open_beta': True})
        self.assertEqual(self.call('/api/studio/theme', 'POST', body={'theme':DEFAULT_THEME})[0], 401)
        for palette in ('midnight', 'orchid', 'arcade'):
            theme = dict(DEFAULT_THEME, palette=palette)
            self.post_guide('studio/theme', {'theme':theme})
            snapshot = read()
            self.assertEqual(snapshot['studio']['theme'], theme)
            self.assertEqual(snapshot['overlay_preview']['theme'], theme)
        self.post_guide('studio/theme', {'theme':theme}, account=self.b)
        source = '/api/overlay/' + self.store.rotate_overlay('11')
        self.assertEqual(read(source, None)['theme'], theme)
        beta(False)
        self.assertEqual(read()['studio']['theme'], DEFAULT_THEME)
        self.assertEqual(read(source, None).get('theme', DEFAULT_THEME), DEFAULT_THEME)
        self.post_guide('studio/theme', {'theme':theme}, 409)
        self.assertEqual(read(token=self.b)['plan'], {'pro': True, 'open_beta': False})
        self.assertEqual(read(token=self.b)['studio']['theme'], theme)
        self.post_guide('studio/theme', {'theme':theme}, account=self.b)
        beta(True)
        self.assertEqual(read(source, None)['theme'], theme)
        self.assertEqual(self.store.profile('11')['owed'], owed)
        with self.store.connection() as db:
            self.assertEqual(dict(db.execute('SELECT user_id,granted FROM memberships')), {'22':1})

    def test_overlay_editor_saves_display_and_reactions_together(self):
        self.assertFalse(json.loads(self.call('/api/me', token=self.a)[1])['studio']['theme_saved'])
        from squat_capture.cloud.overlay_design import DEFAULT_THEME
        self.post_guide('studio/theme', {'theme':dict(DEFAULT_THEME,palette='orchid')},409,account=self.b)
        original = self.store.broadcaster_overlay('11')
        other = self.store.broadcaster_overlay('22')
        theme = dict(DEFAULT_THEME, palette='sunset', layout='vertical', cat='radio',
                     textColor='#ffFfff', numberColor='#fca500', backgroundColor='#402131',
                     rotate=False, session=False, progress=True, owed=False, today=True)
        self.post_guide('studio/theme', {'theme':dict(theme, animation='off')})
        for bad in [dict(cat='none'),dict(layout='compact'),dict(animation='x'),
                    dict(today=1),dict(numberColor='url(x)'),dict(progress=False,today=False),
                    dict(textColor=None),dict(unknown=True)]:
            self.post_guide('studio/theme',{'theme':{**theme,'animation':'both',**bad}},400)
        after = self.store.broadcaster_overlay('11')
        self.assertEqual(after['theme'], theme)
        self.assertEqual(after['animation'], 'off')
        for key in ('owed', 'lifetime', 'completed_periods'):
            self.assertEqual(original[key],after[key])
        self.assertEqual(self.store.broadcaster_overlay('22'),other)
        self.post_guide('studio/theme',{'theme':DEFAULT_THEME})
        self.assertTrue(json.loads(self.call('/api/me', token=self.a)[1])['studio']['theme_saved'])
        self.assertFalse(json.loads(self.call('/api/me', token=self.b)[1])['studio']['theme_saved'])
        self.assertEqual(self.store.broadcaster_overlay('11')['animation'],'off')

    def test_setup_preview_matches_real_overlay_without_issuing_or_resetting_links(self):
        path = '/api/me?overlay=1'
        self.assertEqual(self.call(path)[0], 401)
        viewer = self.store.login({'user_id':'33','login':'viewer'}, {'access_token':'TEST'}, role='viewer')
        self.assertEqual(self.call(path, token=viewer)[0], 403)
        self.store.set_owed('11', 47)
        self.store.set_owed('22', 103)
        self.assertNotIn('overlay_preview', json.loads(self.call('/api/me', token=self.a)[1]))
        before = json.loads(self.call(path, token=self.a)[1])
        self.assertEqual(before['overlay_preview']['owed'], 47)
        self.assertEqual(json.loads(self.call(path, token=self.b)[1])['overlay_preview']['owed'], 103)
        self.assertIsNone(self.store.overlay_hash('11'))

        token = self.store.rotate_overlay('11')
        source = '/api/overlay/' + token
        self.assertEqual(json.loads(self.call(source)[1]), before['overlay_preview'])
        linked = json.loads(self.call(path, token=self.a)[1])
        self.assertNotIn('overlay_preview', linked)
        self.assertTrue(linked['overlay_link']['url'].endswith('/overlay/' + token))
        with self.store.connection() as db:
            db.execute("UPDATE overlays SET encrypted_token=NULL WHERE user_id='11'")
        self.store.set_owed('11', 0)
        legacy = json.loads(self.call(path, token=self.a)[1])
        self.assertTrue(legacy['overlay_link']['legacy'])
        self.assertEqual(legacy['overlay_preview']['owed'], 0)
        self.assertEqual(legacy['overlay_preview'], json.loads(self.call(source)[1]))

    def test_overlay_read_only_rotatable_and_minimal(self):
        self.store.set_owed('11',37)
        token = self.store.rotate_overlay('11')
        status, raw, _ = self.call('/api/overlay/'+token)
        self.assertEqual(status,200)
        self.assertEqual(json.loads(raw), {'owed':37, 'lifetime':0, 'stream':{'state':'checking','completed':0},
                                           'challenge':None, 'supporters':[], 'animation':'both',
                                           'supporter_periods':{'weekly':[], 'monthly':[]},
                                           'completed_periods':{'today':0, 'weekly':0, 'monthly':0}})
        self.assertEqual(self.call('/api/owed','POST',token,{'owed':12})[0],401)
        self.assertEqual(self.call('/overlay/'+token)[0],200)
        new = self.store.rotate_overlay('11')
        self.assertEqual(self.call('/api/overlay/'+token)[0],404)
        self.assertEqual(self.call('/api/overlay/'+new)[0],200)
        bob = self.store.rotate_overlay('22')
        self.assertEqual(self.store.overlay(bob)['owed'],0)

    def test_overlay_push_keeps_the_same_link_and_updates_without_a_new_get(self):
        self.store.save_rules('11', {**self.store.rules('11'), 'trigger_mode':'both',
                                     'reward_id':'extra-squats', 'fries_reward_id':'extra-fries'})
        endpoint = '/api/overlay/' + self.store.rotate_overlay('11')
        headers = {'Accept':'text/event-stream', 'Host':urlsplit(self.settings.origin).netloc}
        self.assertEqual(self.call('/api/overlay/invalid', headers=headers)[0], 404)
        with closing(http.client.HTTPConnection(*self.server.server_address, timeout=2)) as client:
            client.request('GET', endpoint, headers=headers)
            response = client.getresponse()
            self.assertEqual(response.getheader('Content-Type'), 'text/event-stream')
            self.assertIn('no-store', response.getheader('Cache-Control'))

            def snapshot():
                line = response.readline()
                self.assertTrue(line.startswith(b'data: '))
                self.assertEqual(response.readline(), b'\n')
                return json.loads(line[6:])

            self.assertEqual(snapshot(), json.loads(self.call(endpoint)[1]))
            self.store.set_owed('22', 300)
            self.store.receive_event('11', 'channel.subscribe', 'test-sub', {
                'broadcaster_user_id':'11', 'is_gift':False, 'user_name':'Jade'})
            sub = snapshot()
            self.assertEqual(sub['subscriptions'], [dict(id=sub['support']['id'],kind='sub',viewer='Jade',added=5)])
            self.assertEqual((sub['owed'], sub['latest_supporter']['viewer']), (5, 'Jade'))
            self.store.receive_event('11', 'channel.channel_points_custom_reward_redemption.add', 'test-fries', {
                'broadcaster_user_id':'11', 'id':'fries-redemption', 'user_name':'Jade', 'reward':{'id':'extra-fries'}})
            self.assertEqual(snapshot()['owed'], 4)
            _, raw, _ = self.call('/api/capture/free', 'POST', self.a, {'request_id':'dynamic','target':4})
            run = json.loads(raw)['challenge']['id']
            self.assertEqual(snapshot()['challenge']['done'], 0)
            _, raw, _ = self.call('/api/capture/claim', 'POST', self.a, {'run_id':run,'page_id':'camera'})
            lease = json.loads(raw)['lease']
            self.call('/api/capture/progress', 'POST', self.a, {'run_id':run,'lease':lease,'count':1})
            rep = snapshot()
            self.assertEqual((rep['owed'], rep['challenge']['done'], rep['lifetime']), (3, 1, 1))
            self.call('/api/overlay/preview', 'POST', self.a, {'animation':'fries'})
            preview = snapshot()
            self.assertEqual((preview['preview']['animation'], preview['owed']), ('fries', 3))
            self.store.rotate_overlay('11')
            self.assertEqual(response.readline(), b'event: invalid\n')
            self.assertEqual(response.read(), b'data: {}\n\n')
            self.assertEqual(self.call(endpoint)[0], 404)

    def test_overlay_wakes_only_owner_after_commit_and_limits_stream_slots(self):
        from squat_capture.cloud.overlay_updates import OverlayUpdates
        updates = self.store.overlay_updates = OverlayUpdates(capacity=2, per_owner=1)
        endpoint = '/api/overlay/' + self.store.rotate_overlay('11')
        with updates.subscribe('11') as alice, updates.subscribe('22') as bob:
            with updates.subscribe('33') as unavailable:
                self.assertIsNone(unavailable)
            self.assertEqual(self.call(endpoint, headers={'Accept':'text/event-stream'})[0], 503)
            self.assertEqual(self.call(endpoint)[0], 200)
            with self.assertRaises(ValueError):
                with self.store.connection(notify_uid='11') as db:
                    db.execute('UPDATE users SET owed=80 WHERE id=?', ('11',))
                    raise ValueError('rollback')
            self.assertFalse(alice.is_set())
            self.store.set_owed('11', 81)
            self.assertTrue(alice.is_set())
            self.assertFalse(bob.is_set())
        self.assertFalse(updates.listeners)

    def test_overlay_sub_animation_selection_round_trip(self):
        from squat_capture.cloud.overlay_design import DEFAULT_THEME
        endpoint = '/api/overlay/' + self.store.rotate_overlay('11')
        route = '/api/studio/theme'
        status, data, headers = self.call('/assets/alert-dice.png')
        self.assertEqual((status, dict(headers)['Content-Type'], data[1:4]), (200, 'image/png', b'PNG'))
        for picks in ([], ['lift-off'], ['fry-day', 'extra-life'], ['peachy-daydream', 'extra-life', 'lift-off', 'fry-day']):
            theme = dict(DEFAULT_THEME, subAnimations=picks, peachyDaydream=bool(picks))
            self.assertEqual(self.call(route, 'POST', self.a, {'theme': theme})[0], 200)
            self.assertEqual(json.loads(self.call(endpoint)[1])['theme'], theme)
        for invalid in (None, True, 'fry-day', ['stretcher'], ['bad'], [1], [{}], ['lift-off'] * 2, []):
            bad = dict(theme, subAnimations=invalid)
            self.assertEqual(self.call(route, 'POST', self.a, {'theme': bad})[0], 400)
        self.assertEqual(json.loads(self.call(endpoint)[1])['theme'], theme)

    def test_overlay_independent_gift_alerts_and_preview(self):
        from squat_capture.cloud.overlay_design import DEFAULT_THEME
        source = '/api/overlay/' + self.store.rotate_overlay('11')
        route = '/api/studio/theme'
        for picks in ([], ['stretcher'], ['fry-day', 'lift-off', 'peachy-daydream', 'extra-life', 'stretcher']):
            theme = dict(DEFAULT_THEME, subAnimations=[], peachyDaydream=False, giftAnimations=picks,
                         subVolume=0, stretcherVolume=31)
            self.assertEqual(self.call(route, 'POST', self.a, {'theme':theme})[0], 200)
            self.assertEqual(json.loads(self.call(source)[1])['theme'], theme)
        for bad in (None, 'lift-off', ['unknown'], ['lift-off'] * 2, [{}], ['stretcher'] * 6):
            self.assertEqual(self.call(route, 'POST', self.a, {'theme':dict(theme, giftAnimations=bad)})[0], 400)
        self.store.save_rules('11', dict(self.store.rules('11'), trigger_mode='both', gift_reps=3, gift_unit=1, bonuses=[]))
        before = json.loads(self.call(source)[1])
        route = '/api/overlay/preview'
        for bad in ({'kind':'gift'}, {'animation':'fries','kind':'gift'}, {'animation':'fry-day','kind':'bad'},
                    {'animation':'lift-off','kind':'gift','quantity':999}):
            self.assertEqual(self.call(route, 'POST', self.a, bad)[0], 400)
        self.assertEqual(self.call(route, 'POST', self.a, {'animation':'lift-off','kind':'gift'})[0], 200)
        after = json.loads(self.call(source)[1])
        preview = after.pop('preview')
        self.assertEqual((preview['quantity'], preview['animation'], preview['added']), (5, 'lift-off', 15))
        self.assertEqual(after, before)

    def test_gift_tier_preview_uses_saved_rules_and_never_records_a_gift(self):
        from squat_capture.cloud.overlay_design import DEFAULT_THEME
        source = '/api/overlay/' + self.store.rotate_overlay('11')
        for value, status in [(True, 200), (False, 200), (1, 400), ('false', 400)]:
            theme = dict(DEFAULT_THEME, giftTiers=value, giftAnimations=['stretcher'])
            self.assertEqual(self.call('/api/studio/theme', 'POST', self.a, {'theme':theme})[0], status)
            if status == 200:
                self.assertEqual(json.loads(self.call(source)[1])['theme'], theme)
        self.store.save_rules('11', dict(self.store.rules('11'), trigger_mode='both', gift_reps=3,
                                         gift_unit=1, bonuses=[dict(kind='gift', unit=10, reps=2, enabled=True)]))
        before = json.loads(self.call(source)[1])
        for clip, quantity in [('spinach-overdrive', 10), ('night-shift', 20), ('duplication-glitch', 50)]:
            with self.subTest(clip=clip):
                for ext, mime in [('webm','video/webm'), ('webp','image/webp')]:
                    status, data, headers = self.call('/assets/' + clip + '.' + ext)
                    self.assertEqual((status, dict(headers)['Content-Type']), (200, mime))
                    self.assertIn(b'OpusHead' if ext=='webm' else b'ANMF', data)
                payload = dict(animation=clip, kind='gift')
                self.assertEqual(self.call('/api/overlay/preview', 'POST', self.a, payload)[0], 200)
                after = json.loads(self.call(source)[1])
                trial = after.pop('preview')
                self.assertEqual((trial['animation'], trial['quantity'], trial['added']),
                                 (clip, quantity, 3 * quantity + 2 * (quantity // 10)))
                self.assertEqual(after, before)

    def test_overlay_alert_posters_are_static_and_lightweight(self):
        for clip in ('fry-day', 'lift-off', 'extra-life', 'peachy-daydream', 'stretcher',
                     'spinach-overdrive', 'night-shift', 'duplication-glitch'):
            with self.subTest(clip=clip):
                status, data, headers = self.call('/assets/' + clip + '-poster.webp')
                self.assertEqual(status, 200)
                self.assertEqual(dict(headers)['Content-Type'], 'image/webp')
                self.assertEqual(data[8:12], b'WEBP')
                self.assertNotIn(b'ANMF', data)
                self.assertLess(len(data), 16384)

    def test_named_overlay_trials_quote_saved_rules_without_recording_support(self):
        route = '/api/overlay/preview'
        endpoint = '/api/overlay/' + self.store.rotate_overlay('11')
        other = '/api/overlay/' + self.store.rotate_overlay('22')
        self.store.set_owed('11', 631)
        rules = dict(self.store.rules('11'), trigger_mode='both', sub_reps=7, gift_reps=5,
                     gift_unit=1, bonuses=[dict(kind='gift', unit=5, reps=3, enabled=True)])
        self.store.save_rules('11', rules)
        before = json.loads(self.call(endpoint)[1])
        ids = set()
        for clip in ('fry-day', 'lift-off', 'extra-life', 'peachy-daydream', 'stretcher', 'stretcher'):
            status, body = self.call(route, 'POST', self.a, {'animation': clip})[:2]
            self.assertEqual(status, 200)
            self.assertTrue(json.loads(body)['queued'])
            snapshot = json.loads(self.call(endpoint)[1])
            preview = snapshot.pop('preview')
            preview_id = preview.pop('id')
            self.assertNotIn(preview_id, ids)
            self.assertEqual(json.loads(self.call(endpoint)[1])['preview']['id'], preview_id)
            ids.add(preview_id)
            expected = {'animation': clip, 'added': 7}
            if clip == 'stretcher':
                expected.update(quantity=5, added=28)
            self.assertEqual(preview, expected)
            self.assertEqual(snapshot, before)
            self.assertNotIn('preview', json.loads(self.call(other)[1]))
        self.store.save_rules('11', dict(rules, trigger_mode='points'))
        self.assertEqual(self.call(route, 'POST', self.a, {'animation': 'fry-day'})[0], 200)
        self.assertEqual(json.loads(self.call(endpoint)[1])['preview']['added'], 0)
        self.assertEqual(self.store.profile('11')['owed'], 631)

    def test_overlay_preview_is_read_only_and_scoped_to_the_existing_source(self):
        token = self.store.rotate_overlay('11')
        other = self.store.rotate_overlay('22')
        self.store.set_owed('11', 631)
        endpoint = '/api/overlay/' + token
        baseline = json.loads(self.call(endpoint)[1])
        route = '/api/overlay/preview'
        body = {'animation': 'surprise'}
        self.assertEqual(self.call(route, 'POST', body=body)[0], 401)
        self.assertEqual(self.call(route, 'POST', self.a, body, {'X-CSRF-Token': ''})[0], 403)
        self.assertEqual(self.call(route, 'POST', self.a, {'animation': 'custom'})[0], 400)
        self.assertEqual(self.call(route, 'POST', self.a, body)[0], 200)
        result = json.loads(self.call(endpoint)[1])
        first = result.pop('preview')
        self.assertEqual(first['animation'], 'surprise')
        self.assertEqual(result, baseline)
        self.assertNotIn('preview', json.loads(self.call('/api/overlay/' + other)[1]))
        self.assertEqual(self.call(route, 'POST', self.a, {'animation': 'fries'})[0], 200)
        result = json.loads(self.call(endpoint)[1])
        second = result.pop('preview')
        self.assertEqual(second['animation'], 'fries')
        self.assertNotEqual(second['id'], first['id'])
        self.assertEqual(result, baseline)
        replacement = self.store.rotate_overlay('11')
        self.assertNotIn('preview', json.loads(self.call('/api/overlay/' + replacement)[1]))

    def test_hydrate_redemption_queues_once_without_changing_squat_debt(self):
        self.store.set_owed('11', 631)
        rules = {**self.store.rules('11'), 'trigger_mode':'both', 'reward_id':'extra-squats',
                 'reward_reps':1, 'fries_reward_id':'extra-fries'}
        self.store.save_rules('11', rules)
        bind = '/api/interactions/bind'
        self.assertEqual(self.call(bind, 'POST', self.a, {'kind':'hydrate', 'reward_id':'extra-squats'})[0], 409)
        self.assertEqual(self.call(bind, 'POST', self.a, {'kind':'hydrate', 'reward_id':'water'})[0], 200)
        self.assertEqual(self.reward_post('/api/rules', self.a, {**rules, 'reward_id':'water'})[0], 400)
        kind = 'channel.channel_points_custom_reward_redemption.add'
        payload = {'broadcaster_user_id':'11', 'id':'hydrate-1', 'user_name':'Jade', 'reward':{'id':'water'}}
        self.assertTrue(self.store.receive_event('11', kind, 'message-1', payload))
        self.assertFalse(self.store.receive_event('11', kind, 'duplicate', payload))
        account = json.loads(self.call('/api/me', token=self.a)[1])
        [item] = account['interactions']['queue']
        self.assertEqual((item['title'], item['viewer']), ('Hydrate', 'Jade'))
        self.assertEqual({key: value['goal']['unit'] for key, value in account['challenge_templates'].items()},
                         {'squats':'reps', 'hydrate':'confirmation', 'plank':'seconds'})
        self.assertEqual(item['goal'], {'unit':'confirmation', 'default':1, 'min':1, 'max':1})
        self.assertNotIn('squats', {entry['id'] for entry in account['interactions']['types']})
        self.assertEqual(account['user']['owed'], 631)
        self.assertEqual(account['queue'], [])
        overlay = '/api/overlay/' + self.store.rotate_overlay('11')
        self.assertFalse(json.loads(self.call(overlay)[1])['interaction']['completed'])
        complete = '/api/interactions/complete'
        self.assertEqual(self.call(complete, 'POST', self.b, {'item_id':item['id']})[0], 409)
        self.assertEqual(self.call(complete, 'POST', self.a, {'item_id':item['id']})[0], 200)
        self.assertEqual(self.call(complete, 'POST', self.a, {'item_id':item['id']})[0], 200)
        self.assertTrue(json.loads(self.call(overlay)[1])['interaction']['completed'])
        self.assertEqual(self.store.interactions.snapshot('11')['queue'], [])
        self.assertEqual(self.store.profile('11')['lifetime'], 0)
        self.store.receive_event('11', kind, 'squat', {**payload, 'id':'squat-1', 'reward':{'id':'extra-squats'}})
        self.assertEqual(self.store.profile('11')['owed'], 632)
        self.assertEqual(self.store.interactions.snapshot('11')['queue'], [])

    def test_custom_challenge_can_bind_and_complete_without_changing_squat_debt(self):
        self.store.set_owed('11', 631)
        create = '/api/interactions/create'
        fields = {'request_id':'2da792bf-46d8-4508-bf57-120b85123651', 'title':'Push-ups',
                  'completion':'counted', 'target':2}
        status, body, _ = self.call(create, 'POST', self.a, fields)
        self.assertEqual(status, 200)
        kind = json.loads(body)['id']
        self.assertEqual(json.loads(self.call(create, 'POST', self.a, fields)[1])['id'], kind)
        self.assertEqual(self.call(create, 'POST', self.a, {**fields, 'target':3})[0], 409)
        bind = '/api/interactions/bind'
        self.assertEqual(self.call(bind, 'POST', self.b, {'kind':kind, 'reward_id':'pushups'})[0], 400)
        self.assertEqual(self.call(bind, 'POST', self.a, {'kind':kind, 'reward_id':'pushups'})[0], 200)
        self.store.receive_event('11', 'channel.channel_points_custom_reward_redemption.add', 'pushups', {
            'broadcaster_user_id':'11', 'id':'pushups-event', 'user_name':'Jade', 'reward':{'id':'pushups'},
        })
        [item] = self.store.interactions.snapshot('11')['queue']
        self.assertEqual((item['title'], item['goal']['default'], item['progress']), ('Push-ups', 2, 0))
        progress = '/api/interactions/progress'
        for count in (1, 1, 2):
            self.assertEqual(self.call(progress, 'POST', self.a, {'item_id':item['id'], 'count':count})[0], 200)
        self.assertEqual(self.store.interactions.snapshot('11')['queue'], [])
        overlay = '/api/overlay/' + self.store.rotate_overlay('11')
        data = json.loads(self.call(overlay)[1])
        self.assertEqual((data['owed'], data['lifetime'], data['interaction']['completed']), (631, 0, True))

    def test_plank_timer_survives_refresh_and_finishes_without_touching_hydrate_or_debt(self):
        clock = [1000]
        self.store.interactions.clock = lambda: clock[0]
        self.store.set_owed('11', 631)
        for kind, reward in [('hydrate', 'water'), ('plank', 'plank-reward')]:
            self.assertEqual(self.call('/api/interactions/bind', 'POST', self.a,
                                       {'kind':kind, 'reward_id':reward})[0], 200)
        for index, reward in enumerate(['water', 'plank-reward', 'plank-reward']):
            self.store.receive_event('11', 'channel.channel_points_custom_reward_redemption.add', str(index), {
                'broadcaster_user_id':'11', 'id':f'reward-{index}', 'user_name':'Jade', 'reward':{'id':reward},
            })
        hydrate, plank, next_plank = self.store.interactions.snapshot('11')['queue']
        route = '/api/interactions/start'
        fields = {'item_id':plank['id'], 'seconds':23}
        self.assertEqual(self.call(route, 'POST', self.b, fields)[0], 409)
        self.assertEqual(self.call(route, 'POST', self.a, {**fields, 'seconds':0})[0], 400)
        self.assertEqual(self.call(route, 'POST', self.a, {**fields, 'item_id':hydrate['id']})[0], 400)
        self.assertEqual(json.loads(self.call(route, 'POST', self.a, fields)[1])['ends_at'], 1023)
        clock[0] += 2
        self.assertEqual(json.loads(self.call(route, 'POST', self.a, fields)[1])['ends_at'], 1023)
        self.assertEqual(self.call(route, 'POST', self.a, {**fields, 'item_id':next_plank['id']})[0], 409)
        reopened = Store(self.store.path, self.key)
        reopened.interactions.clock = lambda: clock[0]
        self.assertEqual(reopened.interactions.snapshot('11')['queue'][0]['ends_at'], 1023)
        overlay = '/api/overlay/' + self.store.rotate_overlay('11')
        active = json.loads(self.call(overlay)[1])['interaction']
        self.assertEqual((active['kind'], active['ends_at'], active['completed']), ('plank', 1023, False))
        clock[0] = 1023
        self.assertTrue(json.loads(self.call(overlay)[1])['interaction']['completed'])
        self.assertEqual([item['id'] for item in self.store.interactions.snapshot('11')['queue']],
                         [hydrate['id'], next_plank['id']])
        self.assertEqual(self.store.profile('11')['owed'], 631)
        self.assertEqual(self.store.profile('11')['lifetime'], 0)

    def test_daydream_alerts_are_recent_settlements_and_channel_scoped(self):
        import time
        from squat_capture.cloud.subscription_rules import SUBSCRIPTION, RESUBSCRIPTION
        endpoint = '/api/overlay/' + self.store.rotate_overlay('11')
        other = '/api/overlay/' + self.store.rotate_overlay('22')
        self.store.save_rules('11', dict(self.store.rules('11'),trigger_mode='both',sub_reps=7))
        first = dict(broadcaster_user_id='11', user_id='321', user_name='Jade',
                     is_gift=False,tier='1000',cumulative_months=7)
        self.store.receive_event('11',SUBSCRIPTION,'first',first)
        self.store.receive_event('11',SUBSCRIPTION,'first',first)
        self.store.receive_event('11',RESUBSCRIPTION,'paired',first)
        self.store.receive_event('11',SUBSCRIPTION,'gift',dict(first,is_gift=True))
        self.store.save_rules('11', dict(self.store.rules('11'),sub_reps=3))
        self.store.receive_event('11',RESUBSCRIPTION,'second',dict(first,user_id='322',user_name='Peach'))
        self.store.receive_event('11','channel.cheer','other',dict(first,bits=1000))
        before = self.store.profile('11')['owed']
        alerts = json.loads(self.call(endpoint)[1])['subscriptions']
        self.assertEqual([(a['viewer'],a['kind'],a['added']) for a in alerts],
                         [('Jade','sub',7),('Peach','resub',3)])
        self.assertEqual(len({a['id'] for a in alerts}),2)
        self.assertEqual(set(alerts[0]),{'viewer','kind','added','id'})
        self.assertNotIn('subscriptions',json.loads(self.call(other)[1]))
        self.assertEqual(json.loads(self.call(endpoint)[1])['subscriptions'],alerts)
        self.assertEqual(before,self.store.profile('11')['owed'])
        with patch('squat_capture.cloud.overlay_repository.time.time',return_value=time.time()+7):
            self.assertNotIn('subscriptions',json.loads(self.call(endpoint)[1]))

    def test_sub_sound_assets_and_independent_volumes(self):
        from squat_capture.cloud.overlay_design import DEFAULT_THEME
        endpoint = '/api/overlay/' + self.store.rotate_overlay('11')
        for clip in ('fry-day', 'lift-off', 'extra-life', 'peachy-daydream'):
            status, body, headers = self.call('/assets/' + clip + '.webm')
            self.assertEqual((status, dict(headers)['Content-Type']), (200, 'video/webm'))
            for marker in (b'A_OPUS', b'V_VP9', b'\x53\xc0\x81\x01'):
                self.assertIn(marker, body[:1024])
        for enabled, sub, gift in [(True, 0, 100), (True, 100, 0), (False, 33, 45)]:
            theme = dict(DEFAULT_THEME, alertSounds=enabled, subVolume=sub, stretcherVolume=gift)
            self.assertEqual(self.call('/api/studio/theme', 'POST', self.a, {'theme': theme})[0], 200)
            self.assertEqual(json.loads(self.call(endpoint)[1])['theme'], theme)
        for key in ('subVolume', 'stretcherVolume', 'alertSounds'):
            for value in ([1, 'off', None] if key == 'alertSounds' else [-1, 101, 0.1, True, '50', None]):
                bad = dict(theme, **{key: value})
                self.assertEqual(self.call('/api/studio/theme', 'POST', self.a, {'theme': bad})[0], 400)
        self.assertEqual(json.loads(self.call(endpoint)[1])['theme'], theme)

    def test_stretcher_sound_assets_and_settings(self):
        from squat_capture.cloud.overlay_design import DEFAULT_THEME
        link = '/overlay/' + self.store.rotate_overlay('11')
        status, _, headers = self.call(link)
        self.assertEqual(status, 200)
        self.assertIn("media-src 'self';", dict(headers)['Content-Security-Policy'])
        for sound in ('mochi', 'arcade'):
            status, body, headers = self.call('/assets/stretcher-' + sound + '.webm')
            self.assertEqual((status, dict(headers)['Content-Type']), (200, 'video/webm'))
            self.assertIn(b'A_OPUS', body)
            self.assertIn(b'V_VP9', body)
        for sound in ('arcade', 'mochi', 'off'):
            theme = dict(DEFAULT_THEME, stretcherSound=sound)
            self.assertEqual(self.call('/api/studio/theme', 'POST', self.a, {'theme': theme})[0], 200)
            self.assertEqual(json.loads(self.call('/api' + link)[1])['theme'], theme)
        for invalid in ('random', False, None, '/assets/file.webm'):
            theme = dict(DEFAULT_THEME, stretcherSound=invalid)
            self.assertEqual(self.call('/api/studio/theme', 'POST', self.a, {'theme': theme})[0], 400)

    def test_stretcher_uses_single_gift_total_and_original_settlement(self):
        endpoint = '/api/overlay/' + self.store.rotate_overlay('11')
        rules = dict(self.store.rules('11'), trigger_mode='both', gift_reps=5, gift_unit=1,
                     bonuses=[dict(kind='gift', unit=5, reps=3, enabled=True)])
        self.store.save_rules('11', rules)
        def gift(key, quantity, anonymous=False):
            self.store.receive_event('11', 'channel.subscription.gift', key, dict(
                broadcaster_user_id='11', user_name='Jade', user_id='321', total=quantity,
                cumulative_total=120, is_anonymous=anonymous))
        gift('small', 4)
        gift('single', 1)
        self.assertNotIn('subscriptions', json.loads(self.call(endpoint)[1]))
        gift('five', 5)
        gift('five', 5)
        gift('more', 6, True)
        self.store.save_rules('11', dict(rules, gift_reps=2))
        alerts = json.loads(self.call(endpoint)[1])['subscriptions']
        self.assertEqual([(a['viewer'], a['kind'], a['quantity'], a['added']) for a in alerts],
                         [('Jade', 'gift', 5, 28), ('Anonymous', 'gift', 6, 33)])
        for clip in ('fry-day', 'lift-off', 'extra-life', 'stretcher'):
            status, body, headers = self.call('/assets/' + clip + '.webp?play=1')
            self.assertEqual((status, dict(headers)['Content-Type'], body[8:12]), (200, 'image/webp', b'WEBP'))

    def test_daydream_theme_asset_and_zero_batch(self):
        from squat_capture.cloud.overlay_design import DEFAULT_THEME
        endpoint = '/api/overlay/' + self.store.rotate_overlay('11')
        status, body, headers = self.call('/assets/peachy-daydream.webp?play=1')
        self.assertEqual((status,dict(headers)['Content-Type'],body[8:12]),(200,'image/webp',b'WEBP'))
        for setting,status in [('off',400),(False,200),(True,200)]:
            theme = dict(DEFAULT_THEME,peachyDaydream=setting)
            self.assertEqual(self.call('/api/studio/theme','POST',self.a,{'theme':theme})[0],status)
            if status == 200:
                self.assertEqual(json.loads(self.call(endpoint)[1])['theme'],theme)
        self.store.save_rules('11',dict(self.store.rules('11'),trigger_mode='both',sub_unit=2,sub_reps=8))
        self.store.receive_event('11','channel.subscribe','batch',dict(
            broadcaster_user_id='11',user_name='Private',is_anonymous=True,is_gift=False))
        alert, = json.loads(self.call(endpoint)[1])['subscriptions']
        self.assertEqual((alert['viewer'],alert['added']),('Anonymous',0))
        self.assertEqual(self.store.profile('11')['owed'],0)

    def test_overlay_animation_preference_and_recent_reward_events(self):
        token = self.store.rotate_overlay('11')
        other = self.store.rotate_overlay('22')
        self.store.save_rules('11', {**self.store.rules('11'), 'trigger_mode':'both',
                                     'reward_id':'extra-squats', 'fries_reward_id':'extra-fries'})
        self.store.observe_stream('11', {'user_id':'11', 'id':'reward-stream',
                                         'started_at':'2026-01-01T00:00:00Z'})
        self.assertEqual(self.call('/api/overlay/animation', 'POST', self.a, {'animation':'fries'})[0], 200)
        self.assertEqual(self.call('/api/overlay/animation', 'POST', self.a, {'animation':'custom'})[0], 400)
        self.store.receive_event('11', 'channel.subscribe', 'test-sub', {
            'broadcaster_user_id':'11', 'is_gift':False, 'user_name':'Jade',
        })
        self.store.receive_event('11', 'channel.channel_points_custom_reward_redemption.add', 'test-fries', {
            'broadcaster_user_id':'11', 'id':'fries-redemption', 'user_name':'Jade', 'reward':{'id':'extra-fries'},
        })
        result = json.loads(self.call('/api/overlay/'+token)[1])
        self.assertEqual((result['animation'], result['owed']), ('fries', 4))
        self.assertEqual((result['stream']['added'], result['stream']['removed']), (5, 1))
        self.assertEqual(result['stream']['completed'], 0)
        self.assertEqual((result['support']['viewer'], result['support']['added']), ('Jade', 5))
        self.assertEqual((result['fries']['viewer'], result['fries']['removed']), ('Jade', 1))
        self.assertNotIn('test-sub', result['support']['id'])
        result = json.loads(self.call('/api/overlay/'+other)[1])
        self.assertEqual(result['animation'], 'both')
        self.assertNotIn('support', result)
        self.assertNotIn('fries', result)

    def test_manual_set_previews_only_change_the_owners_transient_signal(self):
        from squat_capture.cloud.overlay_design import SET_CLIPS
        source = '/api/overlay/' + self.store.rotate_overlay('11')
        other = '/api/overlay/' + self.store.rotate_overlay('22')
        route = '/api/overlay/preview'
        before = json.loads(self.call(source)[1])
        ids = set()
        for clip in (*SET_CLIPS, SET_CLIPS[-1]):
            status, body, _ = self.call(route, 'POST', self.a, {'animation': clip})
            self.assertEqual(status, 200)
            self.assertTrue(json.loads(body)['queued'])
            snapshot = json.loads(self.call(source)[1])
            preview = snapshot.pop('preview')
            self.assertEqual(snapshot, before)
            self.assertNotIn(preview['id'], ids)
            ids.add(preview.pop('id'))
            self.assertEqual(preview, {'animation': clip})
            self.assertNotIn('preview', json.loads(self.call(other)[1]))
        for invalid in ({'animation':'set-unknown'}, {'animation':clip,'kind':'gift'},
                        {'animation':clip,'reps':10}, {'animation':clip,'added':5}):
            self.assertEqual(self.call(route, 'POST', self.a, invalid)[0], 400)

    def test_overlay_set_fx_assets_and_preferences(self):
        from squat_capture.cloud.overlay_design import DEFAULT_THEME, SET_CLIPS
        endpoint = '/api/overlay/' + self.store.rotate_overlay('11')
        for clip in SET_CLIPS:
            for suffix, mime in (('.png', 'image/png'), ('-poster.png', 'image/png'), ('.mp3', 'audio/mpeg')):
                status, data, headers = self.call('/assets/' + clip + suffix)
                self.assertEqual((status, dict(headers)['Content-Type']), (200, mime))
                self.assertLess(len(data), 80000)
        self.assertEqual(self.call('/assets/set-unknown.mp3')[0], 404)
        for picks in ([], ['set-naptime'], list(SET_CLIPS)):
            theme = dict(DEFAULT_THEME, setAnimations=picks, setVolume=35, subVolume=10, stretcherVolume=0)
            self.assertEqual(self.call('/api/studio/theme','POST',self.a,{'theme':theme})[0], 200)
            self.assertEqual(json.loads(self.call(endpoint)[1])['theme'], theme)
        for bad in (dict(setAnimations=['set-crown']*2), dict(setAnimations=['fry-day']),
                    dict(setAnimations=True), dict(setVolume=True), dict(setVolume=-1), dict(setVolume=101)):
            self.assertEqual(self.call('/api/studio/theme','POST',self.a,{'theme':{**theme, **bad}})[0], 400)
        self.assertEqual(json.loads(self.call(endpoint)[1])['theme'], theme)

    def test_overlay_set_fx_confirmed_once_even_with_auto_continue(self):
        from squat_capture.cloud.overlay_design import DEFAULT_THEME
        endpoint = '/api/overlay/' + self.store.rotate_overlay('11')
        other = '/api/overlay/' + self.store.rotate_overlay('22')
        def post(path, **payload):
            status, raw, _ = self.call('/api/'+path, 'POST', self.a, payload)
            self.assertEqual(status, 200, raw)
            return json.loads(raw)

        post('studio/theme', theme=dict(DEFAULT_THEME, setAnimations=['set-crown']))
        post('daily-reps', limit=100, timezone='UTC')
        def begin(name):
            return post('capture/begin', request_id=name, page_id='cam', target=3,
                        auto_continue=True, run_id=None, queue_seq=None)

        early = begin('partial')
        post('capture/progress', run_id=early['run']['id'], lease=early['lease'], count=2)
        post('capture/end', run_id=early['run']['id'])
        self.assertNotIn('completed_sets', json.loads(self.call(endpoint)[1]))
        current = begin('full')
        report = dict(run_id=current['run']['id'], lease=current['lease'], count=3)
        with closing(http.client.HTTPConnection(*self.server.server_address, timeout=3)) as client:
            client.request('GET', endpoint, headers={'Accept':'text/event-stream', 'Host':urlsplit(self.settings.origin).netloc})
            response = client.getresponse()
            def snapshot():
                line = response.readline()
                self.assertEqual(response.readline(), b'\n')
                return json.loads(line[6:])

            self.assertNotIn('completed_sets', snapshot())
            advance = post('capture/progress', **report)
            ended = snapshot()
            self.assertEqual(ended['challenge']['done'], 0)
            self.assertEqual(ended['completed_sets'], [dict(id=digest(report['run_id']), reps=3, target=3)])
            endpoint = '/api/overlay/' + self.store.rotate_overlay('11')
            self.assertEqual(response.readline(), b'event: invalid\n')
            response.read()
        post('capture/progress', **report)
        self.assertEqual(json.loads(self.call(endpoint)[1])['completed_sets'], ended['completed_sets'])
        post('capture/progress', run_id=advance['next_run']['id'], lease=current['lease'], count=3)
        both = json.loads(self.call(endpoint)[1])['completed_sets']
        self.assertEqual(len({item['id'] for item in both}), 2)
        self.assertEqual(both[0], ended['completed_sets'][0])
        self.assertNotIn('completed_sets', json.loads(self.call(other)[1]))
        with self.store.connection() as db:
            db.execute('UPDATE broadcaster_rep_log SET recorded=recorded-10 WHERE user_id=?', ('11',))
        self.assertNotIn('completed_sets', json.loads(self.call(endpoint)[1]))

    def test_overlay_shows_only_its_owners_challenge_counts(self):
        alice_overlay = self.store.rotate_overlay('11')
        bob_overlay = self.store.rotate_overlay('22')
        _, raw, _ = self.call('/api/capture/free','POST',self.a,{'request_id':'overlay-free','target':5})
        run = json.loads(raw)['challenge']['id']
        _, raw, _ = self.call('/api/capture/claim','POST',self.a,{'run_id':run,'page_id':'camera'})
        lease = json.loads(raw)['lease']
        self.assertEqual(self.call('/api/capture/progress','POST',self.a,{'run_id':run,'lease':lease,'count':2})[0],200)
        self.assertEqual(json.loads(self.call('/api/overlay/'+alice_overlay)[1])['challenge'],
                         {'done':2,'target':5,'status':'active'})
        self.assertIsNone(json.loads(self.call('/api/overlay/'+bob_overlay)[1])['challenge'])

    def test_camera_feed_has_stable_private_link_and_separate_signaling_roles(self):
        root = '/api/camera-feed'
        self.assertEqual(self.call(root + '/link', 'POST', body={})[0], 401)
        status, raw, _ = self.call(root + '/link', 'POST', self.a, {})
        self.assertEqual(status, 200)
        url = json.loads(raw)['url']
        key = urlsplit(url).fragment
        self.assertEqual(json.loads(self.call(root + '/link', 'POST', self.a, {})[1])['url'], url)
        self.assertEqual(json.loads(self.call('/api/me', token=self.a)[1])['camera_feed_url'], url)
        self.assertIsNone(json.loads(self.call('/api/me', token=self.b)[1])['camera_feed_url'])
        from squat_capture.cloud.camera_feed import CloudCameraFeed
        self.assertEqual(CloudCameraFeed(Store(self.store.path, self.key), self.settings.origin).link('11'), url)
        self.assertEqual(self.call('/camera-feed')[0], 200)
        self.assertEqual(self.call('/static/capture/feed.js')[0], 200)
        self.assertEqual(self.call('/static/capture/feed-publisher.js')[0], 200)
        self.assertEqual(self.call('/assets/camera-feed.css')[0], 200)
        self.assertEqual(self.call(root)[0], 404)
        headers = {'X-Camera-Feed-Key':key}
        session_id = '128c482a-4c4d-4d63-988b-09ff2019556c'
        offer = {'id':session_id, 'type':'offer', 'sdp':'sample offer'}
        answer = {'id':session_id, 'type':'answer', 'sdp':'sample answer'}
        self.assertEqual(self.call(root, 'POST', body=offer, headers={**headers,'Origin':'https://other.invalid'})[0], 403)
        self.assertEqual(self.call(root, 'POST', body=answer, headers=headers)[0], 400)
        self.assertEqual(self.call(root, 'POST', body=offer, headers=headers)[0], 200)
        self.assertEqual(self.call(root + '/publish', 'POST', self.b, {'key':key})[0], 403)
        self.assertEqual(self.call(root + '/publish', 'POST', self.a, {'key':key, **offer})[0], 400)
        def publishing(token):
            return json.loads(self.call('/api/me', token=token)[1])['camera_publishing']
        def present():
            return json.loads(self.call(root + '?presence=1', headers=headers)[1])['publishing']
        self.assertEqual(self.call(root + '?presence=1')[0], 404)
        self.assertFalse(present())
        self.assertFalse(publishing(self.a))
        self.assertEqual(self.call(root + '/publish', 'POST', self.a, {'key':key, **answer})[0], 200)
        self.assertTrue(publishing(self.a))
        self.assertTrue(present())
        with patch('squat_capture.cloud.camera_feed.time') as clock:
            clock.monotonic.return_value = 1e15
            self.assertFalse(present())
        self.assertFalse(publishing(self.b))
        published = self.call(root + '/publish', 'POST', self.a, {'key':key})[1]
        self.assertNotIn(b'sample answer', published)
        response = json.loads(self.call(root + '?id=' + session_id, headers=headers)[1])
        self.assertEqual(response, {'sessions':[{'id':session_id, 'answer':{'type':'answer','sdp':'sample answer'}}]})
        self.assertEqual(json.loads(self.call(root + '?id=unknown', headers=headers)[1]), {'sessions':[]})
        self.assertEqual(self.call(root + '/reset', 'POST', self.a, {})[0], 200)
        self.assertEqual(self.call(root, headers=headers)[0], 404)
        self.assertEqual(self.call(root + '?presence=1', headers=headers)[0], 404)
        self.assertFalse(publishing(self.a))

    def test_overlay_url_can_be_copied_again_after_restart_without_rotating(self):
        def saved_link(session):
            return json.loads(self.call('/api/me', token=session)[1])['overlay_link']

        self.assertEqual(self.call('/api/me')[0], 401)
        self.assertEqual(saved_link(self.a), {'url':None, 'legacy':False})
        with self.store.connection() as db:
            db.execute('INSERT INTO overlays(hash,user_id) VALUES(?,?)', (digest('old-token'), '11'))
        self.assertEqual(saved_link(self.a), {'url':None, 'legacy':True})
        self.assertEqual(self.call('/api/overlay/old-token')[0], 200)
        status, body, _ = self.call('/api/overlay/rotate', 'POST', self.a, {})
        self.assertEqual(status, 200)
        link = {'url':json.loads(body)['url'], 'legacy':False}
        self.assertEqual(saved_link(self.a), link)
        self.assertEqual(saved_link(self.b), {'url':None, 'legacy':False})
        restored = Store(self.store.path, self.key)
        self.assertEqual(restored.overlay_link('11', self.settings.origin), link)
        self.assertEqual(self.call('/api/overlay/old-token')[0], 404)

    def test_tokens_encrypted_sessions_and_overlay_hashed(self):
        token = self.store.rotate_overlay('11')
        with self.store.connection() as db:
            encrypted = db.execute('SELECT credentials FROM users WHERE id=?',('11',)).fetchone()[0]
            self.assertNotIn(b'TEST-ACCESS-A',encrypted)
            self.assertIn(b'TEST-ACCESS-A',Fernet(self.key).decrypt(encrypted))
            self.assertEqual(db.execute('SELECT hash FROM overlays').fetchone()[0],digest(token))
            self.assertIsNotNone(db.execute('SELECT hash FROM sessions WHERE hash=?',(digest(self.a),)).fetchone())
        raw = self.store.path.read_bytes()
        for secret in ('TEST-ACCESS-A','TEST-REFRESH-A',self.a,token):
            self.assertNotIn(secret.encode(),raw)

    def test_sessions_expire_logout_and_survive_restart(self):
        restarted = Store(self.store.path,self.key)
        self.assertEqual(restarted.session(self.a)['user_id'],'11')
        self.assertEqual(self.call('/api/logout','POST',self.a,{})[0],200)
        self.assertEqual(self.call('/api/me',token=self.a)[0],401)
        with self.store.connection() as db:
            db.execute('UPDATE sessions SET expires=0')
        self.assertIsNone(self.store.session(self.b))

    def test_state_bound_single_use_and_expired(self):
        state,binding = self.store.start_oauth()
        self.assertFalse(self.store.consume_oauth(state,'wrong-browser'))
        self.assertEqual(self.store.consume_oauth(state,binding),'admin')
        self.assertFalse(self.store.consume_oauth(state,binding))
        state,binding = self.store.start_oauth('viewer')
        self.assertEqual(self.store.consume_oauth(state,binding),'viewer')
        with self.assertRaises(ValueError):
            self.store.start_oauth('unknown')
        state,binding = self.store.start_oauth()
        with self.store.connection() as db:
            db.execute('UPDATE oauth_states SET expires=0')
        self.assertFalse(self.store.consume_oauth(state,binding))

    def test_sessions_have_explicit_roles(self):
        viewer = self.store.login({'user_id':'33','login':'viewer'}, {'access_token':'TEST'}, role='viewer')
        self.assertEqual(self.store.session(self.a)['role'],'admin')
        self.assertEqual(self.store.session(viewer)['role'],'viewer')
        self.assertNotIn('33',self.store.credential_users())
        with self.assertRaisesRegex(ValueError,'no stored Twitch credentials'):
            self.store.credential_snapshot('33')
        with self.assertRaises(ValueError):
            self.store.login({'user_id':'44','login':'invalid'}, {'access_token':'TEST'}, role='owner')

    def test_viewer_login_never_overwrites_broadcaster_credentials(self):
        self.store.login({'user_id':'33','login':'viewer'}, {'access_token':'VIEWER-ONLY'}, role='viewer')
        admin = self.store.login({'user_id':'33','login':'renamed'}, {'access_token':'ADMIN'}, role='admin')
        self.assertEqual(self.store.session(admin)['role'],'admin')
        self.assertEqual(self.store.credential_snapshot('33')[1]['access_token'],'ADMIN')
        self.store.login({'user_id':'33','login':'renamed'}, {'access_token':'NEW-VIEWER'}, role='viewer')
        self.assertEqual(self.store.credential_snapshot('33')[1]['access_token'],'ADMIN')

    def test_avatar_ready_on_login_and_retained_after_profile_timeout(self):
        self.production()
        client = TwitchData(self.store, Mock(), 'client')
        self.server.RequestHandlerClass = make_handler(self.settings, self.store, self.oauth, twitch_data=client)
        avatar = 'https://static-cdn.jtvnw.net/jtv_user_pictures/avatar.png'
        with patch('squat_capture.cloud.twitch_data.json_request', side_effect=[
            {'data':[{'id':'33','profile_image_url':avatar}]}, TimeoutError(),
            {'data':[{'id':'44','profile_image_url':'https://other.example/avatar.png'}]},
        ]) as get:
            for _ in range(2):
                friend = self.twitch_callback('33')
                status, body, _ = self.call('/api/me', token=friend)
                self.assertEqual(status, 200)
                self.assertEqual(json.loads(body)['user']['avatar_url'], avatar)
                self.assertNotIn(b'Bearer ', body)
                self.assertEqual(get.call_args.args[0], 'https://api.twitch.tv/helix/users?id=33')
                self.assertEqual(get.call_args.kwargs['timeout'], 2)
            self.twitch_callback('44')
            self.assertEqual(self.store.profile('44')['avatar_url'], '')
        self.assertEqual(self.store.profile('11')['avatar_url'], '')

    def test_oauth_callback_browser_binding_and_cookie(self):
        status,_,headers = self.call('/auth/twitch')
        self.assertEqual(status,303)
        state = parse_qs(urlsplit(dict(headers)['Location']).query)['state'][0]
        cookie = dict(headers)['Set-Cookie'].split(';')[0]
        path = '/auth/callback?code=test-code&state='+state
        self.assertEqual(self.call(path)[0],400)
        self.oauth.exchange.assert_not_called()
        status,_,headers = self.call(path,headers={'Cookie':cookie})
        self.assertEqual(status,303)
        self.assertEqual(dict(headers)['Location'], '/')
        session_headers = [v for k,v in headers if k=='Set-Cookie' and v.startswith('sc_session=')]
        self.assertEqual(len(session_headers),1)
        self.assertIn('HttpOnly',session_headers[0]); self.assertIn('SameSite=Lax',session_headers[0])
        self.assertEqual(self.call(path,headers={'Cookie':cookie})[0],400)

    def test_viewer_login_creates_limited_session(self):
        status,_,headers = self.call('/viewer/login')
        self.assertEqual(status,303)
        state = parse_qs(urlsplit(dict(headers)['Location']).query)['state'][0]
        oauth_cookie = dict(headers)['Set-Cookie'].split(';')[0]
        status,_,headers = self.call('/auth/callback?code=test-code&state='+state,
                                     headers={'Cookie':oauth_cookie})
        self.assertEqual(status,303)
        self.assertEqual(dict(headers)['Location'],'/viewer')
        raw_session = next(value for key,value in headers if key == 'Set-Cookie' and value.startswith('sc_session='))
        viewer_token = raw_session.split(';',1)[0].split('=',1)[1]
        self.assertEqual(self.store.session(viewer_token)['role'],'viewer')
        self.assertEqual(self.call('/api/me',token=viewer_token)[0],403)
        self.assertEqual(self.call('/api/me/events', token=viewer_token)[0], 403)
        self.assertEqual(self.call('/api/owed','POST',viewer_token,{'owed':10})[0],403)
        self.assertEqual(self.call('/camera',token=viewer_token)[0],303)

    def test_viewer_shell_is_public_and_camera_scoped(self):
        status,body,headers = self.call('/viewer')
        self.assertEqual(status,200)
        self.assertIn(b'Video and pose landmarks stay in your browser',body)
        self.assertIn('camera=(self)',dict(headers)['Permissions-Policy'])

    def test_public_privacy_and_rules_are_static_and_camera_free(self):
        for path, phrase in (('/privacy',b'Your camera stays with you'),('/rules',b'No economic value')):
            status,body,headers = self.call(path)
            self.assertEqual(status,200)
            self.assertIn(phrase,body)
            self.assertIn('camera=()',dict(headers)['Permissions-Policy'])
        self.assertEqual(self.call('/assets/legal.css')[0],200)

    def test_viewer_contribution_api_uses_session_identity(self):
        viewer = self.store.login({'user_id':'33','login':'charlie'}, {'access_token':'TEST'}, role='viewer')
        status,raw,_ = self.call('/api/viewer',token=viewer)
        self.assertEqual(status,200)
        data = json.loads(raw)
        self.assertEqual(data['user'],{'login':'charlie'})
        self.assertTrue(data['can_delete'])
        self.assertEqual(data['community']['daily_limit'],100)
        status,raw,_ = self.call('/api/viewer/start','POST',viewer,{})
        self.assertEqual(status,200)
        run = json.loads(raw)['run']
        self.assertEqual(run['target'],20)
        calibration = {'run_id':run['id'],'standing_angle':165,'squat_angle':95,'duration_ms':3000}
        self.assertEqual(self.call('/api/viewer/calibrate','POST',viewer,calibration)[0],200)
        self.now[0] += 1
        progress = {'run_id':run['id'],'sequence':1,'count':1,'elapsed_ms':1000}
        self.assertEqual(self.call('/api/viewer/progress','POST',viewer,progress)[0],200)
        self.assertEqual(self.call('/api/viewer/progress','POST',viewer,progress)[0],200)
        data = json.loads(self.call('/api/viewer',token=viewer)[1])
        self.assertEqual(data['community']['today'],1)
        self.assertEqual(json.loads(self.call('/api/community')[1])['community_total'],1)
        self.assertEqual(self.call('/api/owed','POST',viewer,{'owed':10})[0],403)

    def test_viewer_can_delete_participation_and_remove_contribution(self):
        viewer = self.store.login({'user_id':'33','login':'charlie'}, {'access_token':'TEST'}, role='viewer')
        _,raw,_ = self.call('/api/viewer/start','POST',viewer,{})
        run = json.loads(raw)['run']
        self.call('/api/viewer/calibrate','POST',viewer,
                  {'run_id':run['id'],'standing_angle':165,'squat_angle':95,'duration_ms':3000})
        self.now[0] += 1
        self.call('/api/viewer/progress','POST',viewer,
                  {'run_id':run['id'],'sequence':1,'count':1,'elapsed_ms':1000})
        self.assertEqual(self.call('/api/viewer/delete','POST',viewer,{'confirm':'no'})[0],400)
        status,_,headers = self.call('/api/viewer/delete','POST',viewer,{'confirm':'DELETE'})
        self.assertEqual(status,200)
        self.assertTrue(any(key == 'Set-Cookie' and 'Max-Age=0' in value for key,value in headers))
        self.assertIsNone(self.store.session(viewer))
        self.assertEqual(json.loads(self.call('/api/community')[1])['community_total'],0)
        with self.assertRaises(ValueError):
            self.store.profile('33')

    def test_viewer_delete_cannot_delete_channel_owner(self):
        admin = self.store.login({'user_id':'11','login':'alice'}, {'access_token':'TEST'})
        self.assertFalse(json.loads(self.call('/api/viewer',token=admin)[1])['can_delete'])
        viewer = self.store.login({'user_id':'11','login':'alice'}, {'access_token':'VIEWER'}, role='viewer')
        self.assertFalse(json.loads(self.call('/api/viewer',token=viewer)[1])['can_delete'])
        self.assertEqual(self.call('/api/viewer/delete','POST',viewer,{'confirm':'DELETE'})[0],400)
        self.assertEqual(self.store.profile('11')['login'],'alice')

    def test_viewer_api_rejects_unexpected_fields_and_impossible_speed(self):
        viewer = self.store.login({'user_id':'33','login':'charlie'}, {'access_token':'TEST'}, role='viewer')
        _,raw,_ = self.call('/api/viewer/start','POST',viewer,{})
        run = json.loads(raw)['run']
        calibration = {'run_id':run['id'],'standing_angle':165,'squat_angle':95,'duration_ms':3000}
        self.assertEqual(self.call('/api/viewer/calibrate','POST',viewer,calibration)[0],200)
        self.now[0] += 1
        too_fast = {'run_id':run['id'],'sequence':1,'count':2,'elapsed_ms':500}
        self.assertEqual(self.call('/api/viewer/progress','POST',viewer,too_fast)[0],409)
        flags = json.loads(self.call('/api/community/admin',token=self.a)[1])['flags']
        self.assertEqual(flags[0]['viewer'],'charlie')
        self.assertEqual(flags[0]['hits'],1)
        self.assertEqual(self.call('/api/viewer/progress','POST',viewer,{**too_fast,'user_id':'22'})[0],400)

    def test_owner_can_review_and_revoke_viewer_contribution(self):
        viewer = self.store.login({'user_id':'33','login':'charlie'}, {'access_token':'TEST'}, role='viewer')
        _,raw,_ = self.call('/api/viewer/start','POST',viewer,{})
        run = json.loads(raw)['run']
        calibration = {'run_id':run['id'],'standing_angle':165,'squat_angle':95,'duration_ms':3000}
        self.call('/api/viewer/calibrate','POST',viewer,calibration)
        self.now[0] += 1
        self.call('/api/viewer/progress','POST',viewer,{'run_id':run['id'],'sequence':1,'count':1,'elapsed_ms':1000})
        status,raw,_ = self.call('/api/community/admin',token=self.a)
        self.assertEqual(status,200)
        contribution = json.loads(raw)['contributions'][0]
        self.assertEqual(contribution['viewer'],'charlie')
        status,raw,_ = self.call('/api/community/revoke','POST',self.a,{'contribution_id':contribution['id']})
        self.assertEqual(status,200)
        self.assertEqual(json.loads(raw)['community_total'],0)
        self.assertEqual(json.loads(self.call('/api/viewer',token=viewer)[1])['community']['today'],0)
        self.assertEqual(self.call('/api/community/revoke','POST',viewer,{'contribution_id':contribution['id']})[0],403)

    def test_profile_and_response_security_headers(self):
        status,body,headers = self.call('/api/me',token=self.a)
        self.assertEqual(status,200)
        self.assertNotIn(b'TEST-ACCESS',body)
        self.assertNotIn(b'credentials',body)
        self.assertEqual(dict(headers)['Cache-Control'],'no-store')
        self.assertEqual(dict(headers)['Referrer-Policy'],'no-referrer')

    def test_static_routes_are_allowlisted(self):
        for path,mime in [('/', 'text/html'),('/assets/cloud.js','text/javascript'),('/assets/cloud.css','text/css'),
                          ('/assets/liveEvents.mjs','text/javascript'),
                          ('/assets/ranking-feeder-cat.png','image/png')]:
            status,body,headers = self.call(path)
            self.assertEqual(status,200)
            self.assertTrue(body)
            self.assertTrue(dict(headers)['Content-Type'].startswith(mime))
        self.assertEqual(self.call('/assets/server.py')[0],404)

    def test_account_omits_legacy_capture_and_overlay_settings(self):
        status,body,_ = self.call('/account',token=self.a)
        self.assertEqual(status,200)
        self.assertIn(b'data-account-panel="overview"', body)
        self.assertIn(b'data-account-nav="reward-rules"', body)
        for marker in (b'data-account-nav="capture"', b'data-account-panel="capture"',
                       b'Challenge queue', b'Free capture', b'/camera?from=capture',
                       b'data-account-nav="overlay"', b'data-account-panel="overlay"',
                       b'OBS overlay', b'id="overlayUrl"', b'id="rotate"'):
            self.assertNotIn(marker, body)

    def test_broadcaster_account_omits_viewer_community_ui(self):
        status,body,_ = self.call('/account',token=self.a)
        self.assertEqual(status,200)
        self.assertNotIn(b'Viewer community', body)
        self.assertNotIn(b'Automatic review flags', body)
        self.assertNotIn(b'href="/viewer"', body)
        self.assertIn(b'id="backToLive" href="/"', body)
        self.assertIn(b'<form id="counter" hidden>', body)

    def test_account_exposes_only_known_event_permissions(self):
        token = self.store.login({'user_id':'11', 'login':'alice'}, {
            'access_token':'TEST-ACCESS-FILTERED',
            'scopes':['bits:read', 'channel:read:redemptions', 'unrelated:scope'],
        })
        status, body, _ = self.call('/api/me', token=token)
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body)['event_permissions'], ['bits:read', 'channel:read:redemptions'])
        self.assertNotIn(b'TEST-ACCESS-FILTERED', body)

    def test_console_design_system_loaded_once_and_scoped(self):
        with patch('squat_capture.cloud.server.REACT_ENTRY') as entry:
            entry.is_file.return_value = True
            for path in ('/', '/history', '/leaderboard', '/streamlabs', '/camera', '/account'):
                with self.subTest(path=path):
                    status, page, _ = self.call(path, token=self.a)
                    self.assertEqual(status, 200)
                    self.assertEqual(page.count(b'/assets/exerfries.css'), 1)
                    self.assertLess(page.index(b'/assets/exerfries.css'), page.index(b'/assets/live-control.css'))
            home = self.call('/')[1]
            self.assertEqual(home.count(b'/assets/exerfries.css'), 1)
            self.assertLess(home.index(b'/assets/exerfries.css'), home.index(b'/assets/home.css'))
            self.assertIn(b'<body class="ef-home">', home)
            self.assertNotIn(b'/assets/live-control.css', home)
            for path in ('/viewer', '/camera-feed'):
                self.assertNotIn(b'/assets/exerfries.css', self.call(path)[1])
        status, css, headers = self.call('/assets/exerfries.css')
        self.assertEqual(status, 200)
        self.assertTrue(dict(headers)['Content-Type'].startswith('text/css'))
        for family in (b'InterLatin', b'ManropeLatin'):
            self.assertIn(b'/assets/' + family + b'.woff2', css)

    def test_product_home_demo_and_session_routing(self):
        status, body, headers = self.call('/')
        self.assertEqual(status,200)
        self.assertIn(b'<h2>How it works</h2>', body)
        self.assertIn("font-src 'self'", dict(headers)['Content-Security-Policy'])
        self.assertNotIn('static-cdn.jtvnw.net', dict(headers)['Content-Security-Policy'])
        for name in ('InterVariable', 'InterLatin', 'ManropeLatin'):
            font_status, font, font_headers = self.call(f'/assets/{name}.woff2')
            self.assertEqual((font_status, dict(font_headers)['Content-Type']), (200, 'font/woff2'))
            self.assertTrue(font.startswith(b'wOF2'))
        self.assertIn(b'<title>Exerfries</title>', body)
        self.assertRegex(body, rb'rel="icon" type="image/webp" href="/assets/exerfries-logo-[a-f0-9]{10}\.webp"')
        self.assertRegex(body, rb'class="brand-logo" src="/assets/exerfries-logo-[a-f0-9]{10}\.webp"')
        self.assertRegex(body, rb'class="brand-wordmark" src="/assets/exerfries-wordmark-[a-f0-9]{10}\.webp" alt="Exerfries"')
        status, wordmark, headers = self.call('/assets/exerfries-wordmark.png')
        self.assertEqual((status,dict(headers)['Content-Type']), (200,'image/png'))
        self.assertTrue(wordmark.startswith(b'\x89PNG'))
        self.assertIn(b'Exercise Or Extra Fries?', body)
        self.assertIn(b' Add Squats</button>', body)
        self.assertIn(b' Feed Fries</button>', body)
        self.assertEqual(len(re.findall(rb'src="/assets/home-fries-[0-9a-f]{10}\.webp"', body)), 2)
        paths = set(re.findall(rb'(?:src|href)="(/assets/[^"]+-[a-f0-9]{10}\.webp)"', body))
        self.assertEqual(len(paths), 4)
        total = 0
        for asset in paths:
            status, image, headers = self.call(asset.decode())
            self.assertEqual(status, 200)
            self.assertIn('immutable', dict(headers)['Cache-Control'])
            self.assertEqual(image[8:12], b'WEBP')
            total += len(image)
        self.assertLess(total, 150_000)
        sprite_status, sprite, sprite_headers = self.call('/assets/home-cat-feeding.png')
        self.assertEqual((sprite_status, dict(sprite_headers)['Content-Type']), (200, 'image/png'))
        self.assertTrue(sprite.startswith(b'\x89PNG\r\n\x1a\n'))
        self.assertEqual(body.count(b'href="/auth/twitch"'),2)
        self.assertNotIn(b'Your session expired',body)
        self.assertNotIn(b'<script>',body)
        for path in ('/assets/home.js','/assets/home.css','/assets/wrappedSky.js','/assets/lift-ready0.png','/assets/home-cat.png',
                     '/assets/home-cat-surprised.png','/assets/exerfries-logo.png?v=glow'):
            self.assertEqual(self.call(path)[0],200)
        status, body, headers = self.call('/',token=self.a)
        self.assertEqual(status,200)
        self.assertNotIn(b'<h2>How it works</h2>',body)
        self.assertIn('static-cdn.jtvnw.net', dict(headers)['Content-Security-Policy'])
        status, body, _ = self.call('/',token='invalid-session')
        self.assertEqual(status,200)
        self.assertIn(b'Your session expired. Log in again.',body)

    def test_oauth_failures_do_not_leak_provider_response(self):
        state,binding = self.store.start_oauth()
        self.oauth.exchange.side_effect = RuntimeError('TEST-SENSITIVE-PROVIDER-RESPONSE')
        status,body,_ = self.call('/auth/callback?state='+state+'&code=test',headers={'Cookie':'sc_oauth='+binding})
        self.assertEqual(status,502)
        self.assertNotIn(b'TEST-SENSITIVE',body)

    def test_settings_require_tls_and_explicit_secrets(self):
        for origin,dev in [('http://public.invalid',False),('http://public.invalid',True),('https://example.com/',False)]:
            with self.assertRaises(ValueError):
                Settings(origin,'id','secret',self.key.decode(),'unused',development=dev)
        with self.assertRaises(ValueError):
            Settings('https://example.com','id','','','unused')

    def test_exchange_validates_client_before_trusting_identity(self):
        token_response = {'access_token':'test','refresh_token':'refresh','expires_in':10}
        identity_response = {'client_id':'wrong','user_id':'11','login':'alice'}
        with patch('squat_capture.cloud.oauth.json_request',side_effect=[token_response,identity_response]):
            with self.assertRaises(ValueError):
                TwitchOAuth('expected','secret','https://example.com/auth/callback').exchange('code')


if __name__ == '__main__':
    unittest.main()
