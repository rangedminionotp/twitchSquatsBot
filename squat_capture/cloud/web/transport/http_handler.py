"""Cloud HTTP transport. Route handlers are supplied by the composition root."""
import hmac
import json
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlsplit

from squat_capture.cloud.web.traffic.bandwidth import EMERGENCY, MEDIA, PUBLIC
from squat_capture.cloud.web.routes.dashboard_paths import CONSOLE_PATHS, DASHBOARD_PATHS
from squat_capture.cloud.web.traffic.download_budget import DownloadBudget
from squat_capture.cloud.web.transport.http_safety import RateLimiter
from squat_capture.cloud.web.transport.transfer import json_bytes, matches, validator


def build_handler(settings, session_lookup, get_routes, actions, eventsub, action_error, camera_feed=None, desktop=None, *, traffic):
    limiter = RateLimiter()
    session_cookie = 'sc_session' if settings.development else '__Host-sc_session'
    state_cookie = 'sc_oauth' if settings.development else '__Host-sc_oauth'

    class Handler(BaseHTTPRequestHandler):
        download_budget = DownloadBudget(settings.database, settings.public_download_mb)

        cutoff = EMERGENCY

        def paused(self):
            # Only short, non-cacheable responses survive maintenance. Even
            # refused requests consume bandwidth, so tell clients to back off.
            self.traffic.charge(256)
            self.close_connection = True
            self.send_response_only(503)
            self.send_header('Retry-After', '3600')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Exerfries-Paused', '1')
            self.send_header('Content-Type', 'text/plain')
            body = b'Temporarily paused for bandwidth protection.'
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            if self.command != 'HEAD':
                self.wfile.write(body)

        def send_error(self, code, message=None, explain=None):
            # Avoid reflecting a potentially large unsupported method in HTML.
            if not self.traffic.limit:
                return super().send_error(code, message, explain)
            if not self.traffic.charge(256):
                return self.paused()
            self.send_response_only(code)
            self.send_header('Content-Length', '0')
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()

        def admit(self):
            if not self.traffic.limit:
                return True
            path = urlsplit(self.path).path
            if self.command == 'GET' and path == '/health':
                return True
            level = self.traffic.level()
            if level >= EMERGENCY:
                self.paused()
                return False
            if path.startswith('/downloads/'):
                self.cutoff = MEDIA
            elif (path.startswith(('/leaderboard/', '/api/leaderboard/', '/viewer', '/api/viewer',
                                   '/api/community', '/auth/', '/overlay/'))
                  or path in ('/privacy', '/rules')):
                self.cutoff = PUBLIC
            elif level >= PUBLIC and (path in DASHBOARD_PATHS or path.startswith(('/static/', '/assets/'))):
                session = session_lookup(self.cookie(session_cookie))
                if not session or session['role'] != 'admin':
                    self.cutoff = PUBLIC
            if level >= self.cutoff:
                self.paused()
                return False
            return True

        def setup(self):
            super().setup()
            self.connection.settimeout(10)

        def log_message(self, *_args):
            # Default logs leak OAuth codes and OBS bearer URLs. No request URLs.
            pass

        def cookie(self, name):
            jar = SimpleCookie()
            try:
                jar.load(self.headers.get('Cookie', ''))
                return jar[name].value if name in jar else ''
            except Exception:
                return ''

        def cookie_header(self, name, value, seconds):
            return ('Set-Cookie', f'{name}={value}; Path=/; HttpOnly; SameSite=Lax; Max-Age={seconds}'
                    + ('' if settings.development else '; Secure'))

        def reply(self, status, body=b'', mime='application/json', headers=(), *, landing_page=False, cache='no-store', snapshot=False):
            if isinstance(body, dict):
                body = json_bytes(body)
            # The caller has already checked the session / link and filters.
            # A validator lets a polling tab reuse its own in-memory copy only.
            if snapshot and status == 200 and self.command == 'GET':
                tag = validator(body)
                headers = [*headers, ('ETag', tag)]
                if matches(self.headers, tag):
                    status, body = 304, b''
            path = urlsplit(self.path).path
            if self.traffic.limit and path == '/health' and self.command == 'GET' and status == 200:
                self.traffic.charge(112)
                self.send_response_only(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(body)))
                self.end_headers()
                return self.wfile.write(body)
            self.send_response(status)
            self.send_header('Content-Type', mime)
            if status != 304:
                self.send_header('Content-Length', str(len(body)))
            self.send_header('Cache-Control', cache)
            self.send_header('Referrer-Policy', 'no-referrer')
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.send_header('X-Frame-Options', 'DENY')
            camera_page = path in ('/camera', '/viewer')
            model_host = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/'
            policy = (f"script-src 'self' 'wasm-unsafe-eval' {model_host}; connect-src 'self' {model_host} https://storage.googleapis.com/mediapipe-models/; media-src 'self' blob:; worker-src 'self' blob:; "
                      if camera_page else "script-src 'self'; connect-src 'self'; ")
            # All console routes can switch to Live control without a page load.
            console = path in CONSOLE_PATHS and not landing_page and status == 200 and mime.startswith('text/html')
            if console:
                policy = ("script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' "
                          "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task; "
                          "media-src 'self' blob:; ")
            if path.startswith('/overlay/') and mime.startswith('text/html'):
                policy += "media-src 'self'; "
            if path == '/camera-feed':
                policy += "media-src 'self' blob:; "
            if path.startswith(('/leaderboard/', '/api/leaderboard/')):
                self.send_header('X-Robots-Tag', 'noindex, nofollow')
            avatars = (path in DASHBOARD_PATHS and not landing_page) or path == '/camera' or path.startswith('/leaderboard/')
            images = "'self' https://static-cdn.jtvnw.net" if avatars else "'self'"
            fonts = "font-src 'self'; " if path in DASHBOARD_PATHS or path == '/camera' else ''
            self.send_header('Content-Security-Policy', "default-src 'none'; " + policy + fonts + f"style-src 'self'; img-src {images}; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
            self.send_header('Permissions-Policy', 'camera=(self), microphone=()' if camera_page or console else 'camera=(), microphone=()')
            if not settings.development:
                self.send_header('Strict-Transport-Security', 'max-age=31536000')
            for key, value in headers:
                self.send_header(key, value)
            size = sum(map(len, self._headers_buffer)) + 2 + len(body)
            if not self.traffic.charge(size, self.cutoff):
                self._headers_buffer.clear()
                return self.paused()
            self.end_headers()
            self.wfile.write(body)

        def redirect(self, target, headers=()):
            self.reply(303, headers=[('Location', target), *headers])

        def valid_host(self):
            if not self.admit():
                return False
            if self.headers.get('Host') != urlsplit(settings.origin).netloc:
                self.reply(400, {'error': 'Unexpected host'})
                return False
            path=urlsplit(self.path).path
            if (path.startswith('/auth/') or path == '/viewer/login') and not limiter.allow('auth',30):
                self.reply(429,{'error':'Too many login attempts. Wait a minute.'})
                return False
            return True

        def do_GET(self):
            if self.valid_host():
                parsed = urlsplit(self.path)
                if camera_feed and parsed.path == '/api/camera-feed':
                    camera_feed.receiver(self, parsed)
                else:
                    get_routes(self, parsed, session_cookie, state_cookie)

        def do_POST(self):
            if not self.valid_host():
                return
            parsed = urlsplit(self.path)
            if desktop and self.path in ('/desktop/pair','/desktop/sync','/desktop/off','/desktop/status'):
                return desktop.receive(self, limiter)
            if camera_feed and parsed.path == '/api/camera-feed':
                camera_feed.receiver(self, parsed)
                return
            if urlsplit(self.path).path == '/eventsub':
                if not settings.enable_events:
                    self.reply(503, b'EventSub not enabled', 'text/plain')
                    return
                try:
                    length = int(self.headers.get('Content-Length', '0'))
                    if not 0 < length <= 65536 or self.headers.get('Transfer-Encoding'):
                        raise ValueError('Invalid body size')
                    status, body = eventsub(self.headers, self.rfile.read(length))
                    self.reply(status, body, 'text/plain; charset=utf-8')
                except ValueError:
                    self.reply(400, {'error': 'Invalid body size'})
                return
            session_token = self.cookie(session_cookie)
            session = session_lookup(session_token)
            if not session:
                self.reply(401, {'error': 'Login required'})
                return
            path = urlsplit(self.path).path
            action = actions.get(path)
            if session['role'] != 'admin' and not (action and action.allow_viewer):
                self.reply(403, {'error': 'Broadcaster access required'})
                return
            if not limiter.allow('write:'+session['user_id'],300):
                self.reply(429,{'error':'Too many changes. Wait a minute.'})
                return
            if (self.headers.get('Origin') != settings.origin or
                    not hmac.compare_digest(self.headers.get('X-CSRF-Token', '').encode(), session['csrf'].encode())):
                self.reply(403, {'error': 'Request verification failed'})
                return
            try:
                length = int(self.headers.get('Content-Length', '0'))
                if not 0 < length <= (action.max_body if action else 4096) or self.headers.get('Content-Type') != 'application/json' or self.headers.get('Transfer-Encoding'):
                    raise ValueError('Expected a small JSON request')
                payload = json.loads(self.rfile.read(length))
                if not isinstance(payload, dict):
                    raise ValueError('Expected a JSON object')
                if not action or not action.accepts(payload):
                    self.reply(400, {'error': 'Unknown action or unexpected fields'})
                    return
                status, body, clear_session = action.handle(session, payload, session_token)
                headers = [self.cookie_header(session_cookie, '', 0)] if clear_session else ()
                self.reply(status, body, headers=headers)
            except (ValueError, UnicodeDecodeError):
                self.reply(400, {'error': 'Invalid request or counter value'})
            except Exception as error:
                response = action.on_error(error) if action and action.on_error else None
                if response is None:
                    response = action_error(error)
                if response is None:
                    raise
                self.reply(*response)

    Handler.traffic = traffic
    return Handler
