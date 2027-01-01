"""Serve the same read-only Overlay snapshot over JSON and Server-Sent Events."""
import json
import logging
import sqlite3
import time

from squat_capture.cloud.overlay.live.overlay_signals import ALERT_WINDOW_SECONDS
from squat_capture.cloud.web.transport.transfer import send_event, start_events


class OverlayReader:
    def __init__(self, store, previews, *, access):
        self.store = store
        self.previews = previews
        self.access = access

    def snapshot(self, token, instance=''):
        signal = None
        if instance and self.store.seasonal:
            try:
                signal = self.store.seasonal.claim(token, instance)
            except sqlite3.Error:
                logging.exception('Seasonal delivery unavailable')
        public = self.store.overlay(token, include_stream=True, include_challenge=True,
                                    access=self.access)
        if public is not None and (preview := self.previews.current(token)):
            public['preview'] = preview
        if public is not None and signal:
            public['seasonal'] = signal
        return public

    def serve(self, request, token, *, heartbeat=False, instance=''):
        if 'text/event-stream' not in request.headers.get('Accept', ''):
            public = self.snapshot(token, instance)
            if public is not None:
                return request.reply(200, public, snapshot=True)
        elif uid := self.store.overlay_owner(token):
            with self.store.overlay_updates.subscribe(uid) as changed:
                if changed is None:
                    return request.reply(503, {'error': 'Use snapshot polling'})
                try:
                    self.stream(request, token, changed, heartbeat, instance)
                except (ConnectionError, TimeoutError):
                    pass  # Browser Source closed or scene switched.
                return
        request.reply(404, {'error': 'Overlay link invalid or reset'})

    def stream(self, request, token, changed, heartbeat=False, instance=''):
        start_events(request)
        previous = None
        while True:
            # Subscribe before reading. A concurrent commit during the read
            # leaves the flag set, so it cannot be lost between snapshots.
            changed.clear()
            public = self.snapshot(token, instance)
            if public is None:
                send_event(request, b'event: invalid\ndata: {}\n\n')
                request.wfile.flush()
                return
            # Old Browser Sources need a message event for their watchdog.
            # New clients opt into named heartbeats that never replay an alert.
            payload = json.dumps(public, separators=(',', ':')).encode()
            if heartbeat and payload == previous:
                send_event(request, b'event: ping\ndata: 1\n\n')
            else:
                send_event(request, b'data: ' + payload + b'\n\n')
                previous = payload
            request.wfile.flush()
            # Recheck calendar boundaries and alert expiry even without a write.
            delay = 5
            for key in ('fries', 'support'):
                if key in public:
                    delay = min(delay, max(0.05, public[key]['created'] + ALERT_WINDOW_SECONDS - time.time()))
            changed.wait(delay)
