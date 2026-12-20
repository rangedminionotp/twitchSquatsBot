"""Cloud read routes, pages, and OAuth redirects."""
from pathlib import Path
from io import BytesIO
from zipfile import ZipFile, ZIP_DEFLATED
from urllib.parse import parse_qs
import re

from squat_capture.cloud.http_safety import RateLimiter
from squat_capture.cloud.transfer import asset_response
from squat_capture.cloud.console_stream import console_snapshot, serve_console
from squat_capture.cloud.leaderboard import leaderboard
from squat_capture.cloud.dashboard_paths import CONSOLE_PATHS, DASHBOARD_PATHS
from squat_capture.cloud.community import CommunityConflict
from squat_capture.cloud.overlay_stream import OverlayReader
from squat_capture.cloud.overlay_design import GIFT_TIERS, SET_CLIPS
from squat_capture.cloud.registration import RegistrationDenied
from squat_capture.cloud.challenge_types import CHALLENGE_TEMPLATES
from squat_capture.cloud.account_repository import SESSION_SECONDS
from squat_capture.cloud.streamlabs_oauth import CALLBACK as STREAMLABS_CALLBACK
from squat_capture.cloud.subscriptions import SCOPES, desired
from squat_capture.cloud.twitch_data import RewardError
from squat_capture.control_panel import react_asset, react_page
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


GIFT_ASSETS = frozenset(f'/assets/{clip}{suffix}' for clip in GIFT_TIERS
                        for suffix in ('.webm', '.webp', '-poster.webp'))
SET_ASSETS = frozenset(f'/assets/{clip}{suffix}' for clip in SET_CLIPS
                       for suffix in ('.png', '-poster.png', '.mp3'))


def read_routes(settings, store, oauth, token_service, twitch_data, donation_workers,
                community, challenges, rewards, react_entry, camera_feed, overlay_previews, registration, streamlabs, desktop, boards, studio):
    overlays = OverlayReader(store, overlay_previews, access=studio.access)
    ranking_reads = RateLimiter()

    def shared_board(handler, parsed):
        match = re.fullmatch(r'(/api)?/leaderboard/([A-Za-z0-9_-]{32})', parsed.path)
        uid = boards.owner(match[2]) if match else None
        if uid is None:
            return handler.reply(404, b'This leaderboard link is unavailable.', 'text/plain; charset=utf-8')
        if not match[1]:
            return handler.reply(200, (STATIC / 'leaderboard.html').read_bytes(), 'text/html; charset=utf-8')
        if not ranking_reads.allow(uid, 600):
            return handler.reply(429, {'error': 'Please try again in a minute.'})
        try:
            args = parse_qs(parsed.query, keep_blank_values=True, max_num_fields=4)
            if args.keys() - {'period','metric','search','offset'} or any(len(v)!=1 for v in args.values()):
                raise ValueError
            filters = {key: values[0] for key, values in args.items()}
            period = filters.get('period', 'year')
            if re.fullmatch('[0-9]{4}', period):
                period = int(period)
            offset = filters.get('offset', '0')
            if not re.fullmatch('[0-9]{1,9}', offset):
                raise ValueError
            data = leaderboard(boards, uid, filters.get('metric','added'), period,
                               filters.get('search',''), int(offset), public=True,
                               avatars=getattr(twitch_data, 'viewer_avatars', None))
        except ValueError:
            return handler.reply(400, {'error':'Invalid leaderboard filter'})
        handler.reply(200, data, snapshot=True)

    def home(handler, parsed, session_cookie, session_token, session):
        expired = not session and (session_token or parse_qs(parsed.query).get('session') == ['expired'])
        status = registration.status()
        page = render_view(STATIC / 'home.html', registrationStatus=status,
                           **({} if expired else {'sessionExpired': ''}),
                           **({} if status == 'paused' else {'registrationPaused': ''}))
        if studio.beta_enabled():
            page = page.replace('class="ef-beta-banner" hidden', 'class="ef-beta-banner"')
        if expired or status == 'paused':
            page = page.replace('class="session-notice" role="status" hidden', 'class="session-notice" role="status"')
        headers = [handler.cookie_header(session_cookie, '', 0)] if expired and session_token else ()
        handler.reply(200, page.encode('utf-8'), 'text/html; charset=utf-8', headers=headers, landing_page=True)

    def account(session, include_overlay, traffic):
        try:
            _, credentials = store.credential_snapshot(session['user_id'])
            scopes = credentials.get('scopes')
        except ValueError:
            scopes = None
        link = store.overlay_link(session['user_id'], settings.origin)
        reward_snapshot = rewards.read(session['user_id'])
        rules = reward_snapshot['rules']
        interactions = store.interactions.snapshot(session['user_id'])
        kinds = desired(rules, any(item['reward_id'] for item in interactions['types']))
        design = studio.public(session['user_id'])
        preview = {}
        if not link['url'] and include_overlay:
            preview['overlay_preview'] = store.broadcaster_overlay(session['user_id'], access=studio.access)
        warning = traffic.notice() if studio.access.is_owner(session['user_id']) else None
        return {'user': store.profile(session['user_id'], include_completion=True), 'csrf': session['csrf'],
                **({'bandwidth': warning} if warning else {}),
                **registration.controls(session['user_id']),
                'event_permissions': None if scopes is None else sorted(set(scopes) & set(SCOPES.values())),
                'required_event_permissions': sorted({SCOPES[kind] for kind in kinds}),
                'authorization': store.auth_health(session['user_id']),
                'onboarding_pending': store.onboarding_pending(session['user_id']),
                'overlay_link': link, **preview,
                'overlay_animation': store.overlay_animation(session['user_id']),
                'camera_feed_url': camera_feed.link(session['user_id']),
                'camera_publishing': camera_feed.publishing(session['user_id']),
                'desktop': desktop.public(session['user_id']),
                'studio': {**store.guide_state(session['user_id']), **design},
                'plan': {'pro': design['pro'], 'open_beta': design['open_beta']},
                'can_manage_beta': studio.access.is_owner(session['user_id']),
                'badges_authorized': 'user:read:chat' in (scopes or []),
                **reward_snapshot, 'queue': store.queue(session['user_id']),
                'stage': 'event-subscription-lifecycle', 'event_listener': store.listener(session['user_id']),
                'events_available': settings.events_for(session['user_id']),
                'challenge': challenges.state(session['user_id']),
                'interactions': interactions,
                'challenge_templates': {key: template.public() for key, template in CHALLENGE_TEMPLATES.items()},
                'can_edit_set_target': True,
                'daily_reps': challenges.daily.state(session['user_id']),
                'stream': store.stream_summary(session['user_id']),
                'streamlabs_connect_available': streamlabs.available,
                'donation_status': donation_workers.status(session['user_id']) if donation_workers else {},
                'capture': 'browser_preview'}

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
        elif path in ('/assets/camera.js', '/assets/capture-core.mjs', '/assets/pose.mjs', '/assets/camera.css',
                      '/assets/activity.css', '/assets/leaderboard.css', '/assets/wrapped.css', '/assets/exerfries.css', '/assets/live-control.css',
                      '/assets/api.js', '/assets/liveEvents.mjs', '/assets/legacyRewards.js', '/assets/rewardRules.css',
                      '/assets/rewardRules.js', '/assets/rewardMath.mjs', '/assets/resourceProvider/rewardRules.js',
                      '/assets/donations.js', '/assets/viewer.js', '/assets/viewer-core.mjs', '/assets/viewer.css',
                      '/assets/legal.css', '/assets/wrappedSky.js'):
            name = path.removeprefix('/assets/')
            mime = 'text/css' if name.endswith('.css') else 'text/javascript'
            asset_response(self, STATIC / name, mime + '; charset=utf-8')
        elif re.fullmatch(r'/assets/react/vision/vision_wasm(?:_nosimd)?_internal\.(?:js|wasm)', path):
            asset = react_entry().parent / 'vision' / Path(path).name
            if not asset.is_file():
                self.reply(404, {'error':'Not found'})
                return
            asset_response(self, asset, 'application/wasm' if asset.suffix == '.wasm' else 'text/javascript')
        elif path.startswith('/assets/react/') and (asset := react_asset(path, react_entry())):
            asset_response(self, asset, 'text/javascript; charset=utf-8', immutable=path.startswith('/assets/react/chunks/'))
        elif path in SHARED_UI:
            asset = STATIC.parent / SHARED_UI[path]
            mime = {'.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml',
                    '.js':'text/javascript; charset=utf-8'}[asset.suffix]
            asset_response(self, asset, mime)
        elif path.startswith('/api/overlay/'):
            overlays.serve(self, path.removeprefix('/api/overlay/'), heartbeat=parsed.query == 'heartbeat=1')
        elif path.startswith('/overlay/'):
            if not store.overlay(path.removeprefix('/overlay/')):
                self.reply(404, {'error': 'Overlay link invalid or reset'})
                return
            page = react_page(render_view(STATIC / 'overlay.html'))
            self.reply(200, page.encode('utf-8'), 'text/html; charset=utf-8')
        elif path in (
                '/assets/exerfries-logo-4193250a61.webp',
                '/assets/exerfries-wordmark-a97ee9513f.webp',
                '/assets/home-sweat-cat-8044eeeabe.webp',
                '/assets/home-fries-e7885d94a6.webp',
                '/assets/ranking-feeder-cat-2ea9c74325.webp',
                '/assets/ranking-trophy-cat-8942710dcd.webp',
                '/assets/setup-complete-cat-5cf2c3a595.webp',
        ):
            asset_response(self, STATIC / Path(path).name, 'image/webp', immutable=True)
        elif path in SET_ASSETS:
            name = Path(path).name
            mime = 'audio/mpeg' if name.endswith('.mp3') else 'image/png'
            asset_response(self, STATIC / name, mime)
        elif path in GIFT_ASSETS or path in ('/assets/cloud.js', '/assets/cloud.css', '/assets/cloud-overlay.css', '/assets/home.css', '/assets/InterVariable.woff2', '/assets/InterLatin.woff2', '/assets/ManropeLatin.woff2', '/assets/resourceProvider/homeDemo.js',
                      '/assets/resourceProvider/cameraCapture.js', '/assets/resourceProvider/donations.js',
                      '/assets/home.js', '/assets/mascot.js', '/assets/home-cat.png', '/assets/home-cat-surprised.png',
                      '/assets/home-sweat-cat.png', '/assets/home-fries.png', '/assets/home-cat-feeding.png',
                      '/assets/exerfries-standby.png', '/assets/DMSansLatin.woff2',
                      '/assets/setup-complete-cat.png', '/assets/ranking-trophy-cat.png',
                      '/assets/ranking-feeder-cat.png',
                      '/assets/radio-idle.webp', '/assets/radio-connect.webp',
                      '/assets/radio-idle.png', '/assets/radio-connected.png', '/assets/radio-signal.png',
                      '/assets/counter-idle.webp', '/assets/counter-idle.png',
                      '/assets/counter-pairing.webp', '/assets/counter-pairing.png',
                      '/assets/counter-paired.webp', '/assets/counter-paired.png',
                      '/assets/counter-retry.webp', '/assets/counter-retry.png',
                      '/assets/lift-rep.webp', '/assets/lift-complete.webp', '/assets/peachy-daydream.webp',
                      '/assets/fry-day.webp', '/assets/lift-off.webp', '/assets/extra-life.webp', '/assets/stretcher.webp',
                      '/assets/alert-dice.png', '/assets/fry-day-poster.webp', '/assets/lift-off-poster.webp', '/assets/extra-life-poster.webp',
                      '/assets/peachy-daydream-poster.webp', '/assets/stretcher-poster.webp',
                      '/assets/fry-day.webm', '/assets/lift-off.webm', '/assets/extra-life.webm',
                      '/assets/peachy-daydream.webm', '/assets/stretcher-mochi.webm', '/assets/stretcher-arcade.webm',
                      '/assets/lift-ready0.png', '/assets/lift-cheer0.png', '/assets/lift-blink.png',
                      '/assets/exerfries-logo.png', '/assets/exerfries-wordmark.png', '/assets/camera-feed.css'):
            name = path.removeprefix('/assets/')
            mime = {'.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8',
                    '.png':'image/png', '.webp':'image/webp', '.webm':'video/webm', '.woff2':'font/woff2'}
            asset_response(self, STATIC / name, mime[Path(name).suffix])
        else:
            self.reply(404, {'error': 'Not found'})

    return dispatch
