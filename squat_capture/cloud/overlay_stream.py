"""Serve the same read-only Overlay snapshot over JSON and Server-Sent Events."""
import json
import time


class OverlayReader:
    def __init__(self, store, previews, *, open_beta=False):
        self.store = store
        self.previews = previews
        self.open_beta = open_beta

    def snapshot(self, token):
        public = self.store.overlay(token, include_stream=True, include_challenge=True,
                                    open_beta=self.open_beta)
        if public is not None and (preview := self.previews.current(token)):
            public['preview'] = preview
        return public

    def serve(self, request, token):
        if 'text/event-stream' not in request.headers.get('Accept', ''):
            public = self.snapshot(token)
            if public is not None:
                return request.reply(200, public)
        elif uid := self.store.overlay_owner(token):
            with self.store.overlay_updates.subscribe(uid) as changed:
                if changed is None:
                    return request.reply(503, {'error': 'Use snapshot polling'})
                try:
                    self.stream(request, token, changed)
                except (ConnectionError, TimeoutError):
                    pass  # Browser Source closed or scene switched.
                return
        request.reply(404, {'error': 'Overlay link invalid or reset'})

    def stream(self, request, token, changed):
        request.send_response(200)
        request.send_header('Content-Type', 'text/event-stream')
        request.send_header('Cache-Control', 'no-store, no-transform')
        request.send_header('X-Accel-Buffering', 'no')
        request.send_header('Referrer-Policy', 'no-referrer')
        request.send_header('X-Content-Type-Options', 'nosniff')
        request.send_header('Connection', 'close')
        request.end_headers()
        while True:
            # Subscribe before reading. A concurrent commit during the read
            # leaves the flag set, so it cannot be lost between snapshots.
            changed.clear()
            public = self.snapshot(token)
            if public is None:
                request.wfile.write(b'event: invalid\ndata: {}\n\n')
                request.wfile.flush()
                return
            request.wfile.write(b'data: ' + json.dumps(public).encode() + b'\n\n')
            request.wfile.flush()
            # Full heartbeats also refresh calendar boundaries and expire alerts.
            delay = 5
            for key in ('fries', 'support'):
                if key in public:
                    delay = min(delay, max(0.05, public[key]['created'] + 6 - time.time()))
            changed.wait(delay)
