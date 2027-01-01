"""In-process wakeups for the single-instance cloud service. No cached viewer data."""
import threading
from contextlib import contextmanager


class OverlayUpdates:
    def __init__(self, capacity=12, per_owner=4):
        # Leave room in the HTTP worker pool for camera reports and Twitch.
        self.slots = threading.BoundedSemaphore(capacity)
        self.per_owner = per_owner
        self.lock = threading.Lock()
        self.listeners = {}

    @contextmanager
    def subscribe(self, uid):
        with self.lock:
            group = self.listeners.get(uid, set())
            available = len(group) < self.per_owner and self.slots.acquire(blocking=False)
            if available:
                event = threading.Event()
                group.add(event)
                self.listeners[uid] = group
        if not available:
            yield None
            return
        try:
            yield event
        finally:
            with self.lock:
                group.remove(event)
                if not group:
                    del self.listeners[uid]
                self.slots.release()

    def notify(self, uid):
        with self.lock:
            for event in self.listeners.get(uid, ()):
                event.set()
