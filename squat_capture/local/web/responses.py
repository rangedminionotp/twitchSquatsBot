"""HTML, JSON and event-stream responses for the local HTTP server."""
import json
from http.server import BaseHTTPRequestHandler

from squat_capture.shared.web.control_panel import CONTROL_HTML, OVERLAY_HTML, POPUP_HTML, react_page


class PageHandler(BaseHTTPRequestHandler):
    def render_overlay(self, page_background="rgba(0, 0, 0, 0)"):
        raise NotImplementedError

    def safe_write(self, body):
        try:
            self.wfile.write(body)
            return True
        except (BrokenPipeError, ConnectionResetError):
            print(json.dumps({"client_disconnected": self.path}), flush=True)
            return False

    def send_json_response(self, status_code, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.safe_write(body)

    def read_json_body(self):
        raw = self.rfile.read(int(self.headers.get("Content-Length", "0")))
        try:
            return json.loads(raw.decode("utf-8") or "{}")
        except json.JSONDecodeError:
            return {}

    def send_api_error(self, error):
        print(json.dumps({"control_api_error": str(error)}), flush=True)
        self.send_json_response(400, {"ok": False, "error": str(error)})

    def serve_control_page(self, *, react=False):
        body = (react_page(CONTROL_HTML) if react else CONTROL_HTML).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.safe_write(body)

    def serve_popup_page(self, page=POPUP_HTML):
        html = page.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        self.send_header("Content-Length", str(len(html)))
        self.end_headers()
        self.wfile.write(html)

    def send_overlay_html(self, page):
        html = page.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        self.send_header("Content-Length", str(len(html)))
        self.end_headers()
        self.safe_write(html)

    def serve_overlay_page(self):
        self.send_overlay_html(react_page(OVERLAY_HTML, surface='local-overlay'))

    def serve_overlay_refresh_page(self):
        self.send_overlay_html(react_page(self.render_overlay()))

    def serve_overlay_key_page(self):
        self.send_overlay_html(react_page(self.render_overlay("#00ff00")))

    def serve_overlay_magenta_key_page(self):
        self.send_overlay_html(react_page(self.render_overlay("#ff00ff")))

    def send_event(self, source, *, initial):
        last_event_id = self.headers.get("Last-Event-ID", str(initial))
        try:
            last_seen_sequence = int(last_event_id or str(initial))
        except ValueError:
            last_seen_sequence = initial

        event = source.wait_for_next(last_seen_sequence, timeout=25.0)
        if event is None:
            body = b"event: keepalive\ndata: {}\n\n"
        else:
            event_id = event.get("sequence", 0)
            body = f"id: {event_id}\ndata: {json.dumps(event)}\n\n".encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        self.send_header("Connection", "keep-alive")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.safe_write(body)
