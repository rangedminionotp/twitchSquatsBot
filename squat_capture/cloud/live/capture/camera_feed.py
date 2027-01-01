"""Account-scoped WebRTC signaling. This service does not handle media."""
import json
import uuid
import time
from threading import Lock
from urllib.parse import parse_qs

from squat_capture.shared.web.camera_feed import CameraFeedSignaling, TOKEN_PATTERN
from squat_capture.cloud.web.transport.http_safety import RateLimiter
from squat_capture.cloud.auth.token_hash import digest


class CloudCameraFeed:
    def __init__(self, store, origin):
        self.store = store
        self.origin = origin
        self.signals = CameraFeedSignaling()
        self.limiter = RateLimiter()
        self.publishers = {}
        self.lock = Lock()
        with store.connection() as db:
            db.execute('CREATE TABLE IF NOT EXISTS camera_feed_keys ('
                       'user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, '
                       'hash TEXT NOT NULL UNIQUE, encrypted_token BLOB NOT NULL)')

    def register(self, actions):
        actions.command('/api/camera-feed/link', self.create_link)
        actions.command('/api/camera-feed/reset', self.reset_link)
        actions.add('/api/camera-feed/publish', self.publish,
                    accepts=lambda body: body.keys() in ({'key'}, {'key', 'id', 'type', 'sdp'}),
                    max_body=32768)

    def link(self, uid):
        with self.store.connection() as db:
            row = db.execute('SELECT encrypted_token FROM camera_feed_keys WHERE user_id=?', (uid,)).fetchone()
        return self._url(self.store.cipher.decrypt(row[0]).decode()) if row else None

    def _url(self, key):
        return self.origin + '/camera-feed#' + key

    def _save(self, uid, reset):
        key = str(uuid.uuid4())
        with self.store.connection() as db:
            db.execute('INSERT INTO camera_feed_keys VALUES(?,?,?) ON CONFLICT(user_id) ' +
                       ('DO UPDATE SET hash=excluded.hash,encrypted_token=excluded.encrypted_token' if reset else 'DO NOTHING'),
                       (uid, digest(key), self.store.cipher.encrypt(key.encode())))
        return {'url': self.link(uid)}

    def create_link(self, uid):
        return self._save(uid, False)

    def reset_link(self, uid):
        result = self._save(uid, True)
        with self.lock:
            self.publishers.pop(uid, None)
        return result

    def publishing(self, uid):
        # Only the authenticated studio can announce a live camera. No camera
        # keys, session descriptions or frames are kept in this presence map.
        with self.lock:
            return self.publishers.get(uid, 0) > time.monotonic()

    def publish(self, session, body, _session_token):
        key = body['key']
        if not isinstance(key, str) or not TOKEN_PATTERN.fullmatch(key):
            return 403, {'error':'Camera feed key is no longer active'}, False
        with self.store.connection() as db:
            active = db.execute('SELECT 1 FROM camera_feed_keys WHERE user_id=? AND hash=?',
                                (session['user_id'], digest(key))).fetchone()
        if not active:
            return 403, {'error':'Camera feed key is no longer active'}, False
        message = {k: body[k] for k in ('id', 'type', 'sdp')} if 'id' in body else None
        if message and message['type'] != 'answer':
            raise ValueError('Expected a WebRTC answer')
        rows = self.signals.exchange(key, message)
        now = time.monotonic()
        with self.lock:
            self.publishers = {uid:expires for uid, expires in self.publishers.items() if expires > now}
            self.publishers[session['user_id']] = now + 12
        # An answered peer only needs its ID for the publisher's liveness check.
        sessions = [{'id':row['id'], 'answer':True} if row.get('answer') else row for row in rows]
        return 200, {'sessions':sessions}, False

    def receiver(self, request, parsed):
        if request.command == 'POST' and request.headers.get('Origin') != self.origin:
            request.reply(403, {'error':'Unexpected origin'})
            return
        key = request.headers.get('X-Camera-Feed-Key', '')
        if not TOKEN_PATTERN.fullmatch(key):
            request.reply(404, {'error':'Camera feed unavailable'})
            return
        hashed = digest(key)
        with self.store.connection() as db:
            active = db.execute('SELECT user_id FROM camera_feed_keys WHERE hash=?', (hashed,)).fetchone()
        if not active:
            request.reply(404, {'error':'Camera feed unavailable'})
            return
        if not self.limiter.allow(hashed, 360):
            request.reply(429, {'error':'Camera feed signaling busy'})
            return
        if request.command == 'GET' and parsed.query == 'presence=1':
            request.reply(200, {'publishing': self.publishing(active[0])})
            return
        try:
            if request.command == 'POST':
                length = int(request.headers.get('Content-Length', '0'))
                if (not 0 < length <= 32768 or request.headers.get('Transfer-Encoding')
                        or request.headers.get('Content-Type') != 'application/json'):
                    raise ValueError('Invalid signaling body')
                body = json.loads(request.rfile.read(length))
                if not isinstance(body, dict) or body.get('type') != 'offer':
                    raise ValueError('Expected a WebRTC offer')
                session_id = body.get('id')
                if not isinstance(session_id, str):
                    raise ValueError('Invalid session ID')
                rows = self.signals.exchange(key, body)
            else:
                session_id = parse_qs(parsed.query).get('id', [''])[0]
                rows = self.signals.exchange(key)
        except (ValueError, UnicodeDecodeError):
            request.reply(400, {'error':'Invalid camera feed signaling'})
            return
        request.reply(200, {'sessions':[{'id':row['id'], 'answer':row.get('answer')}
                                        for row in rows if row['id'] == session_id]})
