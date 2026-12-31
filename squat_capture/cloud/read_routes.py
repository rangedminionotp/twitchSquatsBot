"""Cloud read routes, pages, and OAuth redirects."""
from io import BytesIO
from zipfile import ZipFile, ZIP_DEFLATED
from urllib.parse import parse_qs

from squat_capture.cloud.asset_routes import STATIC, serve_asset
from squat_capture.cloud.console_stream import console_snapshot, serve_console
from squat_capture.cloud.dashboard_paths import CONSOLE_PATHS, DASHBOARD_PATHS
from squat_capture.cloud.community import CommunityConflict
from squat_capture.cloud.registration import RegistrationDenied
from squat_capture.cloud.account_repository import SESSION_SECONDS
from squat_capture.cloud.streamlabs_oauth import CALLBACK as STREAMLABS_CALLBACK
from squat_capture.cloud.subscriptions import SCOPES
from squat_capture.cloud.twitch_data import RewardError
from squat_capture.control_panel import react_page
from squat_capture.ui_templates import render_view


def read_routes(settings, store, oauth, token_service, twitch_data, community, challenges,
                react_entry, registration, streamlabs, *, account, shared_board, overlays, beta_enabled):
    def home(handler, parsed, session_cookie, session_token, session):
        expired = not session and (session_token or parse_qs(parsed.query).get('session') == ['expired'])
        status = registration.status()
        page = render_view(STATIC / 'home.html', registrationStatus=status,
                           **({} if expired else {'sessionExpired': ''}),
                           **({} if status == 'paused' else {'registrationPaused': ''}))
        if beta_enabled():
            page = page.replace('class="ef-beta-banner" hidden', 'class="ef-beta-banner"')
        if expired or status == 'paused':
            page = page.replace('class="session-notice" role="status" hidden', 'class="session-notice" role="status"')
        headers = [handler.cookie_header(session_cookie, '', 0)] if expired and session_token else ()
        handler.reply(200, page.encode('utf-8'), 'text/html; charset=utf-8', headers=headers, landing_page=True)

    def dispatch(self, parsed, session_cookie, state_cookie):
        path = parsed.path
        if path.startswith(('/leaderboard/', '/api/leaderboard/')):
            shared_board(self, parsed)
        elif path == '/health':
            try:
                store.check_health()
                self.reply(200,{'ok':True})
            except Exception:self.reply(503,{'ok':False})
        elif path == STREAMLABS_CALLBACK:
            self.redirect(streamlabs.finish(self.cookie(session_cookie), parse_qs(parsed.query, keep_blank_values=True)))
        elif path == '/auth/twitch':
            query = parse_qs(parsed.query)
            events = settings.events_available and query.get('events') == ['1']
            purpose = 'admin'
            if events:
                target = query.get('return', [''])[0]
                purpose = target if target in ('rewards', 'setup') else 'events'
            session = store.session(self.cookie(session_cookie))
            badges = query.get('badges') == ['1']
            if badges:
                if not session or session['role'] != 'admin':
                    self.reply(403, {'error': 'Broadcaster access required'})
                    return
                purpose = 'badges'
            if session and session['role']=='admin' and (events or badges):
                granted = set(store.credential_snapshot(session['user_id'])[1].get('scopes') or [])
                badges = badges or 'user:read:chat' in granted
                events = events or bool(granted.intersection(SCOPES.values()))
            state, binding = store.start_oauth(purpose)
            if badges:
                target = oauth.authorize_url(state,events=events,badges=True)
            else:
                target = oauth.authorize_url(state, events=True) if events else oauth.authorize_url(state)
            self.redirect(target, [self.cookie_header(state_cookie, binding, 600)])
        elif path == '/viewer/login':
            state, binding = store.start_oauth('viewer')
            self.redirect(oauth.authorize_url(state), [self.cookie_header(state_cookie, binding, 600)])
        elif path == '/auth/callback':
            query = parse_qs(parsed.query)
            state = query.get('state', [''])[0]
            clear = self.cookie_header(state_cookie, '', 0)
            purpose = store.consume_oauth(state, self.cookie(state_cookie))
            if not purpose:
                self.reply(400, {'error': 'Invalid or expired login. Start again.'}, headers=[clear])
                return
            destination = {'events': '/dashboard/settings/live-events', 'rewards': '/dashboard/settings/rewards', 'setup':'/',
                           'admin': '/', 'viewer': '/viewer', 'badges':'/history'}[purpose]
            if 'error' in query or not query.get('code'):
                if purpose in ('events', 'rewards', 'setup', 'badges') and store.session(self.cookie(session_cookie)):
                    self.redirect(destination + '?authorization=cancelled', [clear])
                    return
                self.reply(400, {'error': 'Authorization was not completed. Start again.'}, headers=[clear])
                return
            preserve = ('user:read:chat', *(SCOPES.values() if settings.events_available else ())) if purpose == 'admin' else ()
            badges = purpose == 'badges'
            if purpose in ('events', 'rewards', 'setup', 'badges'):
                purpose = 'admin'
            try:
                identity, tokens = oauth.exchange(query['code'][0])
                if badges:
                    current = store.session(self.cookie(session_cookie))
                    if not current or current['role'] != 'admin' or current['user_id'] != identity['user_id']:
                        self.reply(403, {'error':'Reconnect the same broadcaster account.'}, headers=[clear])
                        return
                    existing = store.credential_snapshot(current['user_id'])[1].get('scopes') or []
                    required = set(existing).intersection(('user:read:chat', *SCOPES.values()))
                    if not (required | {'user:read:chat'}).issubset(tokens.get('scopes') or []):
                        self.redirect('/history?authorization=cancelled', [clear])
                        return
                token = store.login(identity, tokens, role=purpose, check_admission=registration.check,
                                    preserve_scopes=preserve)
                if token_service:
                    token_service.invalidate(identity['user_id'])
                if purpose == 'admin' and twitch_data:
                    twitch_data.refresh_avatar(identity['user_id'], login_token=tokens['access_token'])
            except RegistrationDenied:
                if settings.public_registration:
                    self.redirect('/', [clear])
                else:
                    self.reply(403, {'error': 'This beta is invite-only. Ask the operator to allow your Twitch user ID.'}, headers=[clear])
                return
            except Exception:
                # Do not expose OAuth response bodies, tokens or DB errors.
                self.reply(502, {'error': 'Twitch login failed. Please retry.'}, headers=[clear])
                return
            store.logout(self.cookie(session_cookie))
            self.redirect(destination,
                          [clear, self.cookie_header(session_cookie, token, SESSION_SECONDS)])
        elif path in ('/api/me', '/api/me/events'):
            session = store.session(self.cookie(session_cookie))
            if not session:
                self.reply(401, {'error': 'Login required'})
                return
            if session['role'] != 'admin':
                self.reply(403, {'error': 'Broadcaster access required'})
                return
            query = parse_qs(parsed.query)
            include_overlay = query.get('overlay') == ['1']
            if path == '/api/me/events':
                if self.headers.get('Origin', settings.origin) != settings.origin:
                    return self.reply(403)
                return serve_console(self, store, session, self.cookie(session_cookie),
                                     lambda: console_snapshot(account(session, include_overlay, self.traffic)))
            data = account(session, include_overlay, self.traffic)
            if query.get('console') == ['1']:
                console_snapshot(data)
            self.reply(200, data, snapshot=True)
        elif path == '/downloads/Exerfries-Windows.zip':
            session = store.session(self.cookie(session_cookie))
            if not session or session['role'] != 'admin':
                return self.reply(403, {'error':'Broadcaster access required'})
            root = STATIC.parents[1] / 'scripts'
            files = ['ExerfriesCameraTest.pyw','streamlabs_test.py','requirements-streamlabs-test.txt',
                     'install_counter.py', *['streamlabs_counter/'+name+'.py' for name in
                      ('__init__','app','sync','session','camera','pose','detector','watcher',
                       'preflight','tray','package','rehearsal','view','diagnostics')]]
            data = BytesIO()
            with ZipFile(data,'w',ZIP_DEFLATED) as archive:
                for name in files:
                    archive.write(root/name, 'Exerfries/scripts/'+name)
                archive.write(STATIC/'lift-rep.webp', 'Exerfries/static/cloud/lift-rep.webp')
                archive.write(root.parent/'docs/streamlabs-camera-test.md','Exerfries/README.md')
            self.reply(200,data.getvalue(),'application/zip',
                       [('Content-Disposition','attachment; filename="Exerfries-Windows.zip"')])
        elif path == '/api/community':
            try:
                self.reply(200, community.public())
            except CommunityConflict as error:
                self.reply(503, {'error':str(error)})
        elif path == '/api/community/admin':
            session = store.session(self.cookie(session_cookie))
            if not session:
                self.reply(401, {'error':'Login required'})
            elif session['role'] != 'admin':
                self.reply(403, {'error':'Broadcaster access required'})
            else:
                try:self.reply(200, community.admin(session['user_id']))
                except CommunityConflict as error:self.reply(403, {'error':str(error)})
        elif path == '/api/viewer':
            session = store.session(self.cookie(session_cookie))
            if not session:
                self.reply(401, {'error':'Login required'})
                return
            try:
                profile = store.profile(session['user_id'])
                self.reply(200, {'user':{'login':profile['login']}, 'csrf':session['csrf'],
                                 'community':community.viewer(session['user_id'])})
            except CommunityConflict as error:
                self.reply(503, {'error':str(error)})
        elif path == '/api/rewards':
            session = store.session(self.cookie(session_cookie))
            if not session:
                self.reply(401, {'error':'Login required'})
            elif session['role'] != 'admin':
                self.reply(403, {'error':'Broadcaster access required'})
            elif not settings.events_for(session['user_id']):
                self.reply(503, {'code':'disabled', 'error':'Live events are not enabled for this account.'})
            elif not twitch_data:
                self.reply(503, {'code':'unavailable', 'error':'Twitch data service unavailable'})
            else:
                try:
                    self.reply(200, {'rewards':twitch_data.rewards(session['user_id'])})
                except RewardError as error:
                    self.reply(error.status, {'code':error.code, 'error':str(error)})
                except Exception:
                    self.reply(502, {'code':'unavailable', 'error':'Could not reach Twitch. Try again shortly.'})
        elif path == '/api/capture/run':
            session = store.session(self.cookie(session_cookie))
            if not session:
                self.reply(401, {'error': 'Login required'})
                return
            if session['role'] != 'admin':
                self.reply(403, {'error': 'Broadcaster access required'})
                return
            run_id = parse_qs(parsed.query).get('id', [''])[0]
            run = challenges.state(session['user_id'], run_id) if run_id else None
            self.reply(200 if run else 404, {'run':run} if run else {'error':'Challenge not found'})
        elif path in DASHBOARD_PATHS:
            session_token = self.cookie(session_cookie)
            session = store.session(session_token)
            if not session or session['role'] != 'admin':
                if path == '/':
                    return home(self, parsed, session_cookie, session_token, session)
                self.redirect('/?session=expired' if session_token and not session else '/')
                return
            name = 'dashboard.html' if path in CONSOLE_PATHS and react_entry().is_file() else 'index.html'
            page = render_view(STATIC / name)
            if name == 'index.html' and not react_entry().is_file():
                page = page.replace('<body ', '<body data-legacy-rewards ')
            self.reply(200, page.encode('utf-8'), 'text/html; charset=utf-8')
        elif path == '/camera':
            session = store.session(self.cookie(session_cookie))
            if not session or session['role'] != 'admin':
                self.redirect('/')
                return
            self.reply(200, render_view(STATIC / 'camera.html').encode('utf-8'), 'text/html; charset=utf-8')
        elif path == '/viewer':
            page = react_page(render_view(STATIC / 'viewer.html'))
            self.reply(200, page.encode('utf-8'), 'text/html; charset=utf-8')
        elif path == '/camera-feed':
            self.reply(200, render_view(STATIC / 'camera-feed.html').encode('utf-8'), 'text/html; charset=utf-8')
        elif path in ('/privacy','/rules'):
            page = react_page(render_view(STATIC / (path.removeprefix('/') + '.html')))
            self.reply(200, page.encode('utf-8'), 'text/html; charset=utf-8')
        elif path.startswith('/api/overlay/'):
            query = parse_qs(parsed.query)
            overlays.serve(self, path.removeprefix('/api/overlay/'), heartbeat=query.get('heartbeat') == ['1'],
                           instance=query.get('instance', [''])[0])
        elif path.startswith('/overlay/'):
            if not store.overlay(path.removeprefix('/overlay/')):
                self.reply(404, {'error': 'Overlay link invalid or reset'})
                return
            page = react_page(render_view(STATIC / 'overlay.html'))
            self.reply(200, page.encode('utf-8'), 'text/html; charset=utf-8')
        else:
            serve_asset(self, path, react_entry, seasonal=store.seasonal)

    return dispatch
