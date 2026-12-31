"""Isolated UI fixture. Fake OAuth, loopback only, ephemeral DB; NEVER deploy."""
import os
import tempfile
from pathlib import Path
from urllib.parse import urlencode
from cryptography.fernet import Fernet
from squat_capture.cloud.store import Store
from squat_capture.cloud.leaderboard_repository import LeaderboardRepository
from squat_capture.cloud.server import Settings, make_handler, ThreadingHTTPServer


class WelcomeOAuth:
    def authorize_url(self, state):
        from squat_capture.cloud.token_hash import digest
        with store.connection() as db:
            purpose = db.execute('SELECT purpose FROM oauth_states WHERE hash=?',(digest(state),)).fetchone()[0]
        return '/auth/callback?' + urlencode(dict(state=state, code=purpose))

    def exchange(self, code):
        return dict(user_id='994', login='LocalPlayer'), {'access_token':'local-only'}


class FakeOAuth:
    def authorize_url(self,state):return '/auth/callback?'+urlencode({'state':state,'code':'fake-test-only'})
    def exchange(self,code):return {'user_id':'991','login':'UI_TEST_ONLY'},{'access_token':'fake-test-only'}


if __name__=='__main__':
    port=int(os.environ.get('DUO_CLOUD_PORT',18090))
    with tempfile.TemporaryDirectory() as directory:
        key=Fernet.generate_key()
        store=Store(Path(directory)/'ui.sqlite3',key)
        identity = {'user_id':'991','login':'UI_TEST_ONLY'}
        store.login(identity, {'access_token':'fake-test-only'})
        store.finish_onboarding(identity['user_id'])
        boards = LeaderboardRepository(store.connection)
        boards.share_link(identity['user_id'], 'create')
        boards.share_link(identity['user_id'], 'enable_activity')
        play = os.environ.get('DUO_LOCAL_PLAY')=='1'
        welcome = os.environ.get('DUO_WELCOME')=='1'
        settings=Settings(f'http://127.0.0.1:{port}','fake','fake',key.decode(),str(store.path),development=True,
                          community_owner_id=identity['user_id'], viewer_share_board=True, community_play=play,
                          open_beta=welcome, viewer_share_rules=welcome,
                          viewer_tip_url='https://streamlabs.com/ui_test_only/tip' if welcome else '')

        class Preview(make_handler(settings,store,WelcomeOAuth() if welcome else FakeOAuth())):
            destinations = {'/preview/live':'/', '/preview/settings':'/dashboard/settings',
                            '/preview/streamlabs':'/streamlabs', '/preview/leaderboard':'/leaderboard',
                            '/preview/history':'/history'}

            participants = {'/preview/viewer':('992','LocalViewer'), '/preview/second':('993','SecondViewer')} if play else {}
            destinations.update({path:'/viewer' for path in participants})

            def reply(self, status, body=b'', mime='application/json', *args, **kwargs):
                if not welcome and mime.startswith('text/html') and isinstance(body, bytes):
                    body = body.replace(b'<body', b'<body data-offline-preview', 1)
                return super().reply(status, body, mime, *args, **kwargs)

            def do_GET(self):
                if self.path not in self.destinations:
                    return super().do_GET()
                if not self.valid_host():
                    return
                if self.headers.get('Sec-Fetch-Site') == 'cross-site':
                    return self.reply(403)
                # Issue only the fixture identity in this disposable store.
                if self.path in self.participants:
                    uid, login = self.participants[self.path]
                    token = store.login(dict(user_id=uid, login=login), {}, role='viewer')
                else:
                    token = store.login(identity, {'access_token':'fake-test-only'})
                self.redirect(self.destinations[self.path], [self.cookie_header('sc_session', token, 3600)])

        server=ThreadingHTTPServer(('127.0.0.1',port),Preview)
        print(f'TEST ONLY: http://127.0.0.1:{port} — fake account, ephemeral data, no platform workers',flush=True)
        try:server.serve_forever()
        except KeyboardInterrupt:pass
        finally:server.server_close()
