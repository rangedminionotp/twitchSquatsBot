"""Short-lived animation signals for existing Browser Sources."""
import secrets
import time
from threading import Lock

from squat_capture.cloud.debt_rules import DebtEvent, event_change
from squat_capture.cloud.overlay_design import SET_CLIPS, SUB_CLIPS
from squat_capture.cloud.token_hash import digest


class OverlayPreviews:
    def __init__(self, overlay_hash, clock=time.monotonic, *, rules, notify=None):
        self.rules = rules
        self.overlay_hash = overlay_hash
        self.notify = notify
        self.clock = clock
        self.lock = Lock()
        self.pending = {}

    def publish(self, uid, animation, kind='auto'):
        if kind not in ('auto', 'gift') or (kind == 'gift' and animation not in (*SUB_CLIPS, 'stretcher')):
            raise ValueError('Invalid preview kind')
        if animation not in ('surprise', 'fries', 'stretcher', *SUB_CLIPS, *SET_CLIPS):
            raise ValueError('Invalid preview animation')
        key = self.overlay_hash(uid)
        if key is None:
            raise ValueError('Create an Overlay URL first')
        preview = {'id': secrets.token_urlsafe(12), 'animation': animation}
        if animation in SUB_CLIPS or animation == 'stretcher':
            # Quote the saved rules without recording an event or advancing a batch.
            event = DebtEvent('subscription')
            if kind == 'gift' or animation == 'stretcher':
                event = DebtEvent('gift', quantity=5)
                preview['quantity'] = event.quantity
            preview['added'] = event_change(event, self.rules(uid), owed=0).amount
        with self.lock:
            now = self.clock()
            self.pending = {key: item for key, item in self.pending.items() if item[0] > now}
            self.pending[key] = (now + 8, preview)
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
