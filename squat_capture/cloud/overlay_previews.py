"""Short-lived animation signals for existing Browser Sources."""
import secrets
import time
from threading import Lock

from squat_capture.cloud.token_hash import digest


class OverlayPreviews:
    def __init__(self, overlay_hash, clock=time.monotonic, *, notify=None):
        self.overlay_hash = overlay_hash
        self.notify = notify
        self.clock = clock
        self.lock = Lock()
        self.pending = {}

    def publish(self, uid, animation):
        if animation not in ('surprise', 'fries'):
            raise ValueError('Invalid preview animation')
        key = self.overlay_hash(uid)
        if key is None:
            raise ValueError('Create an Overlay URL first')
        with self.lock:
            now = self.clock()
            self.pending = {key: item for key, item in self.pending.items() if item[0] > now}
            self.pending[key] = (now + 8, {'id': secrets.token_urlsafe(12), 'animation': animation})
        if self.notify:
            self.notify(uid)
        return {'queued': True}

    def current(self, token):
        key = digest(token)
        with self.lock:
            item = self.pending.get(key)
            if item is None:
                return None
            expires, preview = item
            if expires <= self.clock():
                del self.pending[key]
                return None
            return preview
