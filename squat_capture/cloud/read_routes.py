"""Cloud read routes, pages, and OAuth redirects."""
from pathlib import Path
from io import BytesIO
from zipfile import ZipFile, ZIP_DEFLATED
from urllib.parse import parse_qs

from squat_capture.cloud.community import CommunityConflict
from squat_capture.cloud.overlay_stream import OverlayReader
from squat_capture.cloud.registration import RegistrationDenied
from squat_capture.cloud.challenge_types import CHALLENGE_TEMPLATES
from squat_capture.cloud.store import SESSION_SECONDS
from squat_capture.cloud.streamlabs_oauth import CALLBACK as STREAMLABS_CALLBACK
from squat_capture.cloud.subscriptions import SCOPES
from squat_capture.cloud.chat import SCOPES as CHAT_SCOPES
from squat_capture.cloud.twitch_data import RewardError
from squat_capture.control_panel import REACT_URL, react_page
from squat_capture.ui_templates import render_view

STATIC = Path(__file__).resolve().parents[2] / 'static' / 'cloud'
SHARED_UI = {
    '/static/control/css/tokens.css': 'control/css/tokens.css',
    '/static/control/css/components.css': 'control/css/components.css',
    '/static/control/css/layout.css': 'control/css/layout.css',
    '/static/control/squat-cat.png': 'control/squat-cat.png',
    '/static/control/squat-cat-original.svg': 'control/squat-cat-original.svg',
    '/static/control/mascot.png': 'control/mascot.png',
    '/static/capture/camera.css': 'capture/camera.css',
    '/static/capture/feed.js': 'capture/feed.js',
    '/static/capture/feed-peer.js': 'capture/feed-peer.js',
    '/static/capture/feed-publisher.js': 'capture/feed-publisher.js',
}


def read_routes(settings, store, oauth, token_service, twitch_data, donation_workers,
                community, challenges, donations, react_entry, camera_feed, overlay_previews, registration, streamlabs, desktop, plans):
    overlays = OverlayReader(store, overlay_previews)

    def dispatch(self, parsed, session_cookie, state_cookie):
        path = parsed.path
        if path == '/health':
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
                purpose = 'rewards' if query.get('return') == ['rewards'] else 'events'
            session = store.session(self.cookie(session_cookie))
            chat = query.get('chat') == ['1']
            if chat:
                purpose = 'chat'
            if session and session['role']=='admin' and (events or chat):
                granted = set(store.credential_snapshot(session['user_id'])[1].get('scopes') or [])
                chat = chat or set(CHAT_SCOPES)<=granted
                events = events or bool(granted.intersection(SCOPES.values()))
            state, binding = store.start_oauth(purpose)
            if chat:
                target = oauth.authorize_url(state,events=events,chat=True)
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
            destination = {'events': '/account#live-events', 'rewards': '/account#reward-rules',
                           'admin': '/dashboard', 'viewer': '/viewer', 'chat':'/dashboard#integrations'}[purpose]
            if 'error' in query or not query.get('code'):
                if purpose in ('events', 'rewards','chat') and store.session(self.cookie(session_cookie)):
                    self.redirect(destination.replace('#', '?authorization=cancelled#'), [clear])
                    return
                self.reply(400, {'error': 'Authorization was not completed. Start again.'}, headers=[clear])
                return
            preserve = (*CHAT_SCOPES, *(SCOPES.values() if settings.events_available else ())) if purpose == 'admin' else ()
            if purpose in ('events', 'rewards','chat'):
                purpose = 'admin'
            try:
                identity, tokens = oauth.exchange(query['code'][0])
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
        elif path == '/api/me':
            session = store.session(self.cookie(session_cookie))
            if not session:
                self.reply(401, {'error': 'Login required'})
                return
            if session['role'] != 'admin':
                self.reply(403, {'error': 'Broadcaster access required'})
                return
            try:
                _, credentials = store.credential_snapshot(session['user_id'])
                scopes = credentials.get('scopes')
            except ValueError:
                scopes = None
            link = store.overlay_link(session['user_id'], settings.origin)
            preview = {}
            if not link['url'] and parse_qs(parsed.query).get('overlay') == ['1']:
                preview['overlay_preview'] = store.broadcaster_overlay(session['user_id'])
            self.reply(200, {'user': store.profile(session['user_id']), 'csrf': session['csrf'],
                             **registration.controls(session['user_id']),
                             'event_permissions': None if scopes is None else sorted(set(scopes) & set(SCOPES.values())),
                             'authorization': store.auth_health(session['user_id']),
                             'onboarding_pending': store.onboarding_pending(session['user_id']),
                             'overlay_link': link, **preview,
                             'overlay_animation': store.overlay_animation(session['user_id']),
                             'camera_feed_url': camera_feed.link(session['user_id']),
                             'desktop': desktop.public(session['user_id']),
                             'studio': store.studio.public(session['user_id']),
                             'plan': plans.public(session['user_id']),
                             'chat_authorized': set(CHAT_SCOPES).issubset(scopes or []),
                             'rules': store.rules(session['user_id']), 'queue': store.queue(session['user_id']),
                             'stage': 'event-subscription-lifecycle', 'event_listener': store.listener(session['user_id']),
                             'events_available': settings.events_for(session['user_id']),
                             'challenge': challenges.state(session['user_id']),
                             'interactions': store.interactions.snapshot(session['user_id']),
                             'challenge_templates': {key: template.public() for key, template in CHALLENGE_TEMPLATES.items()},
                             'can_edit_set_target': True,
                             'daily_reps': challenges.daily.state(session['user_id']),
                             'stream': store.stream_summary(session['user_id']),
                             'donations': donations.public(session['user_id']),
                             'streamlabs_connect_available': streamlabs.available,
                             'donation_status': donation_workers.status(session['user_id']) if donation_workers else {},
                             'capture': 'browser_preview'})
        elif path == '/downloads/Exerfries-Windows.zip':
            session = store.session(self.cookie(session_cookie))
            if not session or session['role'] != 'admin':
                return self.reply(403, {'error':'Broadcaster access required'})
            root = STATIC.parents[1] / 'scripts'
            files = ['ExerfriesCameraTest.pyw','streamlabs_test.py','requirements-streamlabs-test.txt',
                     'install_counter.py', *['streamlabs_counter/'+name+'.py' for name in
                      ('__init__','app','sync','camera','detector','watcher')]]
            data = BytesIO()
            with ZipFile(data,'w',ZIP_DEFLATED) as archive:
                for name in files:
                    archive.write(root/name, 'Exerfries/scripts/'+name)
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
        elif path in ('/dashboard', '/account'):
            session_token = self.cookie(session_cookie)
            session = store.session(session_token)
            if not session or session['role'] != 'admin':
                self.redirect('/?session=expired' if session_token and not session else '/')
                return
            name = 'dashboard.html' if path == '/dashboard' and react_entry().is_file() else 'index.html'
            self.reply(200, render_view(STATIC / name).encode('utf-8'), 'text/html; charset=utf-8')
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
        elif path in ('/assets/camera.js', '/assets/capture-core.mjs', '/assets/pose.mjs', '/assets/camera.css',
                      '/assets/rewardRules.js', '/assets/rewardMath.mjs', '/assets/resourceProvider/rewardRules.js',
                      '/assets/donations.js', '/assets/viewer.js', '/assets/viewer-core.mjs', '/assets/viewer.css',
                      '/assets/legal.css'):
            name = path.removeprefix('/assets/')
            mime = 'text/css' if name.endswith('.css') else 'text/javascript'
            self.reply(200, (STATIC / name).read_bytes(), mime + '; charset=utf-8')
        elif path == REACT_URL and react_entry().is_file():
            self.reply(200, react_entry().read_bytes(), 'text/javascript; charset=utf-8')
        elif path in SHARED_UI:
            asset = STATIC.parent / SHARED_UI[path]
            mime = {'.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml',
                    '.js':'text/javascript; charset=utf-8'}[asset.suffix]
            self.reply(200, asset.read_bytes(), mime)
        elif path.startswith('/api/overlay/'):
            overlays.serve(self, path.removeprefix('/api/overlay/'))
        elif path.startswith('/overlay/'):
            if not store.overlay(path.removeprefix('/overlay/')):
                self.reply(404, {'error': 'Overlay link invalid or reset'})
                return
            page = react_page(render_view(STATIC / 'overlay.html'))
            self.reply(200, page.encode('utf-8'), 'text/html; charset=utf-8')
        elif path == '/':
            session_token = self.cookie(session_cookie)
            session = store.session(session_token)
            if session and session['role'] == 'admin':
                self.redirect('/dashboard')
                return
            expired = not session and (session_token or parse_qs(parsed.query).get('session') == ['expired'])
            status = registration.status()
            page = render_view(STATIC / 'home.html', registrationStatus=status,
                               **({} if expired else {'sessionExpired': ''}),
                               **({} if status == 'paused' else {'registrationPaused': ''}))
            if expired or status == 'paused':
                page = page.replace('class="session-notice" role="status" hidden', 'class="session-notice" role="status"')
            headers = [self.cookie_header(session_cookie, '', 0)] if expired and session_token else ()
            self.reply(200, page.encode('utf-8'), 'text/html; charset=utf-8', headers=headers)
        elif path in ('/assets/cloud.js', '/assets/cloud.css', '/assets/cloud-overlay.css', '/assets/home.css', '/assets/InterVariable.woff2', '/assets/resourceProvider/homeDemo.js',
                      '/assets/resourceProvider/cameraCapture.js', '/assets/resourceProvider/donations.js',
                      '/assets/home.js', '/assets/mascot.js', '/assets/home-cat.png', '/assets/home-cat-surprised.png',
                      '/assets/home-sweat-cat.png', '/assets/home-fries.png', '/assets/home-cat-feeding.png',
                      '/assets/exerfries-standby.png',
                      '/assets/exerfries-logo.png', '/assets/camera-feed.css'):
            name = path.removeprefix('/assets/')
            mime = {'.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8',
                    '.png':'image/png', '.woff2':'font/woff2'}
            self.reply(200, (STATIC / name).read_bytes(), mime[Path(name).suffix])
        else:
            self.reply(404, {'error': 'Not found'})

    return dispatch
