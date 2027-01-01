"""Local server entry point and composition of camera, Twitch and overlay services."""
import json
import os
import sys
from http.server import ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from squat_capture.local.camera.camera_overlay import CAMERA_CONTROL
from squat_capture.local.camera.commands import camera_progress, queue_action
from squat_capture.local.camera.popup import PopupState, open_popup
from squat_capture.local.game.gate import check_game
from squat_capture.local.game.window_lock import is_locked, lock_windows, release_soft_lock
from squat_capture.local.overlay import updates
from squat_capture.local.overlay.presentation import render_overlay
from squat_capture.local.overlay.state import ChallengeOverlayState
from squat_capture.local.state.app_config import APP_CONFIG
from squat_capture.local.state.app_stats import APP_STATS
from squat_capture.local.twitch.redemptions import handle_notification, match_reward, summarize_redemption
from squat_capture.local.twitch.twitch_eventsub_websocket import TwitchService
from squat_capture.local.twitch.webhook import handle_callback
from squat_capture.local.web.responses import PageHandler
from squat_capture.shared.support.support_events import SupportService
from squat_capture.shared.web.camera_feed import CameraFeedSignaling, SIGNAL_PATH
from squat_capture.shared.web.control_panel import CAMERA_FEED_HTML, REACT_ENTRY, react_asset, static_asset


HOST = "0.0.0.0"
PORT = int(os.environ.get("PORT", "8080"))
CALLBACK_PATH = os.environ.get("TWITCH_CALLBACK_PATH", "/eventsub")
POPUP_PATH = os.environ.get("TWITCH_POPUP_PATH", "/squat-popup")
POPUP_EVENTS_PATH = os.environ.get("TWITCH_POPUP_EVENTS_PATH", "/popup-events")
OVERLAY_PATH = os.environ.get("TWITCH_OVERLAY_PATH", "/overlay")
OVERLAY_REFRESH_PATH = os.environ.get("TWITCH_OVERLAY_REFRESH_PATH", "/overlay-refresh")
OVERLAY_KEY_PATH = os.environ.get("TWITCH_OVERLAY_KEY_PATH", "/overlay-key")
OVERLAY_MAGENTA_KEY_PATH = os.environ.get("TWITCH_OVERLAY_MAGENTA_KEY_PATH", "/overlay-magenta-key")
OVERLAY_EVENTS_PATH = os.environ.get("TWITCH_OVERLAY_EVENTS_PATH", "/overlay-events")
OVERLAY_STATE_PATH = os.environ.get("TWITCH_OVERLAY_STATE_PATH", "/overlay-state")
SQUAT_PROGRESS_PATH = os.environ.get("TWITCH_SQUAT_PROGRESS_PATH", "/squat-progress")
SQUAT_COMPLETE_PATH = os.environ.get("TWITCH_SQUAT_COMPLETE_PATH", "/squat-complete")
EVENTSUB_SECRET = os.environ.get("TWITCH_EVENTSUB_SECRET", "")
BROADCASTER_LOGIN = os.environ.get("TWITCH_BROADCASTER_LOGIN", "")
TARGET_REWARD_TITLE = os.environ.get("TARGET_REWARD_TITLE", "")
TARGET_REWARD_ID = os.environ.get("TARGET_REWARD_ID", "")
AUTO_OPEN_POPUP = os.environ.get("AUTO_OPEN_POPUP", "1") == "1"
POPUP_OPEN_URL = os.environ.get("POPUP_OPEN_URL", f"http://127.0.0.1:{PORT}{POPUP_PATH}")
DEFAULT_SQUAT_TARGET = int(os.environ.get("DEFAULT_SQUAT_TARGET", "10"))
MAX_SESSION_SQUATS = int(os.environ.get("MAX_SESSION_SQUATS", "100"))
POPUP_VERSION = "2026-07-12-live-progress-1"
RIOT_CHECK_ENABLED = os.environ.get("RIOT_CHECK_ENABLED", "1") == "1"
RIOT_CHECK_COMMAND = os.environ.get("RIOT_CHECK_COMMAND", f'"{sys.executable}" -m squat_capture.script')
SOFT_LOCK_ENABLED = os.environ.get("SOFT_LOCK_ENABLED", "1") == "1"


class RedeemPopupState(PopupState):
    def __init__(self):
        super().__init__(MAX_SESSION_SQUATS, lambda title: extract_squat_target(title))


CAMERA_FEED = CameraFeedSignaling()
POPUP_STATE = RedeemPopupState()
OVERLAY_STATE = ChallengeOverlayState()


def extract_squat_target(reward_title):
    if not reward_title:
        return DEFAULT_SQUAT_TARGET

    digits = "".join(character if character.isdigit() else " " for character in reward_title)
    for token in digits.split():
        parsed = int(token)
        if parsed > 0:
            return parsed
    return DEFAULT_SQUAT_TARGET


def maybe_open_popup():
    open_popup(CAMERA_CONTROL, POPUP_STATE, AUTO_OPEN_POPUP, POPUP_OPEN_URL)


def soft_lock_game_windows(popup_job):
    return lock_windows(popup_job, SOFT_LOCK_ENABLED)


def publish_overlay_active(popup_job, soft_lock_result=None):
    return updates.active(popup_job, soft_lock_result, APP_STATS, OVERLAY_STATE, DEFAULT_SQUAT_TARGET)


def publish_overlay_progress(progress_payload):
    return updates.progress(progress_payload, POPUP_STATE, APP_STATS, OVERLAY_STATE, DEFAULT_SQUAT_TARGET, is_locked)


def publish_overlay_skipped(reason, user_login=None, reward_title=None):
    return updates.skipped(reason, user_login, reward_title, OVERLAY_STATE)


def build_refresh_overlay_html(page_background="rgba(0, 0, 0, 0)"):
    state = OVERLAY_STATE.snapshot()
    if state.get("status") in ("active", "complete"):
        state.update(POPUP_STATE.progress_snapshot())
    return render_overlay(state, page_background, OVERLAY_STATE_PATH)


def should_trigger_popup_from_riot_check():
    return check_game(APP_CONFIG, RIOT_CHECK_ENABLED, RIOT_CHECK_COMMAND)


def get_matching_redemption(payload):
    return match_reward(payload, APP_CONFIG, BROADCASTER_LOGIN, TARGET_REWARD_ID, TARGET_REWARD_TITLE)


def process_eventsub_notification(payload):
    handle_notification(
        payload, SUPPORT_SERVICE, get_matching_redemption, APP_CONFIG, APP_STATS,
        OVERLAY_STATE, DEFAULT_SQUAT_TARGET,
    )


def legacy_process_eventsub_notification(payload):
    """Compatibility path for older popup integrations."""
    if SUPPORT_SERVICE.twitch(payload):
        return
    if CAMERA_CONTROL.snapshot()["page_connected"]:
        publish_overlay_skipped("Camera Overlay is in manual mode; switch to Capture in /control", "", "")
        return
    summary = summarize_redemption(payload)
    print(json.dumps({"incoming_redemption": summary}), flush=True)
    matched = get_matching_redemption(payload)
    if matched is None:
        print(json.dumps({"matched": False}), flush=True)
        return

    user_login = matched.get("user_login") or "unknown_user"
    reward_title = matched.get("reward_title") or "unknown_reward"
    should_trigger, trigger_reason = should_trigger_popup_from_riot_check()
    print(json.dumps({"riot_gate": {"allowed": should_trigger, "reason": trigger_reason,
        "user_login": user_login, "reward_title": reward_title}}), flush=True)
    if not should_trigger:
        publish_overlay_skipped(trigger_reason, user_login, reward_title)
        return

    popup_job, session_limit = POPUP_STATE.publish(matched)
    print(json.dumps({"session_limit": session_limit}), flush=True)
    if popup_job is None:
        publish_overlay_skipped(session_limit["reason"], user_login, reward_title)
        return

    soft_lock_result = soft_lock_game_windows(popup_job)
    print(json.dumps({"soft_lock": soft_lock_result}), flush=True)
    print(json.dumps({"overlay": publish_overlay_active(popup_job, soft_lock_result)}), flush=True)
    maybe_open_popup()
    print(f"{user_login} redeemed {reward_title}", flush=True)


SUPPORT_SERVICE = SupportService(APP_CONFIG, APP_STATS, OVERLAY_STATE.publish)


def update_stream_session(stream_id, status):
    stats = APP_STATS.observe_stream(stream_id, status)
    OVERLAY_STATE.publish(stats)


TWITCH_SERVICE = TwitchService(APP_CONFIG, process_eventsub_notification, update_stream_session)


class EventSubHandler(PageHandler):
    render_overlay = staticmethod(build_refresh_overlay_html)
    seen_message_ids = set()

    def serve_overlay_events(self):
        self.send_event(OVERLAY_STATE, initial=-1)

    def serve_overlay_state(self):
        state = OVERLAY_STATE.snapshot()
        state.update(APP_STATS.snapshot())
        if state.get("status") in ("active", "complete"):
            progress_state = POPUP_STATE.progress_snapshot()
            state.update(
                {
                    "squat_count": progress_state["squat_count"],
                    "squat_target": progress_state["squat_target"],
                    "progress_updated_at": progress_state["progress_updated_at"],
                }
            )
        self.send_json_response(200, state)

    def serve_popup_events(self):
        self.send_event(POPUP_STATE, initial=0)

    def do_GET(self):
        parsed_path = urlparse(self.path)
        if parsed_path.path == SIGNAL_PATH:
            self.serve_camera_signaling()
            return
        if parsed_path.path == "/camera-feed":
            self.serve_popup_page(CAMERA_FEED_HTML)
            return
        if asset := react_asset(parsed_path.path, REACT_ENTRY):
            body = asset.read_bytes()
            self.send_response(200)
            self.send_header('Content-Type', 'text/javascript; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.send_header('Cache-Control', 'no-cache')
            self.end_headers()
            self.safe_write(body)
            return
        if parsed_path.path == "/api/web-config":
            self.send_json_response(200, {
                "popupEventsPath": POPUP_EVENTS_PATH,
                "squatProgressPath": SQUAT_PROGRESS_PATH,
                "squatCompletePath": SQUAT_COMPLETE_PATH,
                "defaultSquatTarget": DEFAULT_SQUAT_TARGET,
                "popupVersion": POPUP_VERSION,
                "overlayEventsPath": OVERLAY_EVENTS_PATH,
                "overlayStatePath": OVERLAY_STATE_PATH,
            })
            return
        if parsed_path.path.startswith('/static/'):
            asset = static_asset(parsed_path.path)
            if asset is None:
                self.send_error(404)
                return
            body, content_type = asset
            self.send_response(200)
            self.send_header('Content-Type', content_type)
            self.send_header('Content-Length', str(len(body)))
            self.send_header('Cache-Control', 'no-cache')
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.end_headers()
            self.safe_write(body)
            return
        if parsed_path.path in ("/control", "/control/"):
            self.serve_control_page()
            return
        if parsed_path.path == "/control/react":
            self.serve_control_page(react=True)
            return

        if parsed_path.path == "/api/settings":
            self.send_json_response(200, {
                "ok": True,
                "settings": APP_CONFIG.public(),
                "twitch": {**TWITCH_SERVICE.status, "auth_state": TWITCH_SERVICE.auth_state},
                "support": SUPPORT_SERVICE.status,
            })
            return

        if parsed_path.path == "/api/diagnostics":
            self.send_json_response(200, {"health": TWITCH_SERVICE.health(),
                "providers": dict(SUPPORT_SERVICE.status), "activity": APP_STATS.activity(),
                "events": SUPPORT_SERVICE.diagnostics()})
            return

        if parsed_path.path == "/api/stats":
            self.send_json_response(200, {"ok": True, **APP_STATS.control_snapshot()})
            return

        if parsed_path.path == "/api/broadcast-overlay":
            self.send_json_response(200, APP_STATS.broadcast_snapshot())
            return

        if parsed_path.path == "/api/supporter-avatars":
            requested = urlparse(self.path).query
            ids = set()
            if len(requested) <= 2500:
                ids = set(parse_qs(requested).get("id", []))
            allowed = dict.fromkeys(row.get("twitch_user_id") for row in APP_STATS.control_snapshot()["session_support"])
            visible = [key for key in allowed if key in ids][:100]
            try:
                avatars = TWITCH_SERVICE.supporter_avatars(visible)
            except Exception:
                avatars = {}
            self.send_json_response(200, {"avatars": avatars})
            return

        if parsed_path.path == "/api/twitch/rewards":
            try:
                self.send_json_response(200, {"ok": True, "rewards": TWITCH_SERVICE.rewards()})
            except Exception as error:
                self.send_api_error(error)
            return

        if parsed_path.path == CALLBACK_PATH:
            self.send_json_response(
                200,
                {
                    "ok": True,
                    "channel": BROADCASTER_LOGIN,
                    "reward_title": TARGET_REWARD_TITLE,
                    "reward_id": TARGET_REWARD_ID,
                    "popup_path": POPUP_PATH,
                    "popup_events_path": POPUP_EVENTS_PATH,
                    "overlay_path": OVERLAY_PATH,
                    "overlay_refresh_path": OVERLAY_REFRESH_PATH,
                    "overlay_key_path": OVERLAY_KEY_PATH,
                    "overlay_magenta_key_path": OVERLAY_MAGENTA_KEY_PATH,
                    "overlay_events_path": OVERLAY_EVENTS_PATH,
                    "overlay_state_path": OVERLAY_STATE_PATH,
                    "squat_progress_path": SQUAT_PROGRESS_PATH,
                    "squat_complete_path": SQUAT_COMPLETE_PATH,
                    "auto_open_popup": AUTO_OPEN_POPUP,
                    "soft_lock_enabled": SOFT_LOCK_ENABLED,
                    "max_session_squats": MAX_SESSION_SQUATS,
                    "session_squats_accepted": POPUP_STATE.session_squats_accepted,
                    "remaining_session_squats": POPUP_STATE.remaining_session_squats(),
                },
            )
            return

        if parsed_path.path == "/api/camera":
            self.send_json_response(200, {**CAMERA_CONTROL.snapshot(), "queue": APP_STATS.queue_snapshot()})
            return

        if parsed_path.path == "/api/queue":
            self.send_json_response(200, APP_STATS.queue_snapshot())
            return

        if parsed_path.path == POPUP_PATH or parsed_path.path in ("/", "/camera-overlay", "/capture", "/capture/"):
            self.serve_popup_page()
            return

        if parsed_path.path == POPUP_EVENTS_PATH:
            self.serve_popup_events()
            return

        if parsed_path.path == OVERLAY_PATH or parsed_path.path == "/overlay/":
            self.serve_overlay_page()
            return

        if parsed_path.path == OVERLAY_REFRESH_PATH:
            self.serve_overlay_refresh_page()
            return

        if parsed_path.path == OVERLAY_KEY_PATH:
            self.serve_overlay_key_page()
            return

        if parsed_path.path == OVERLAY_MAGENTA_KEY_PATH:
            self.serve_overlay_magenta_key_page()
            return

        if parsed_path.path == OVERLAY_EVENTS_PATH:
            self.serve_overlay_events()
            return

        if parsed_path.path == OVERLAY_STATE_PATH:
            self.serve_overlay_state()
            return

        self.send_response(404)
        self.end_headers()

    def serve_camera_signaling(self):
        host = self.headers.get("Host", "")
        if host.partition(":")[0] not in ("127.0.0.1", "localhost") or self.headers.get("Sec-Fetch-Site") not in (None, "same-origin"):
            self.send_json_response(403, {"error": "Camera feed requires a local origin"})
            return
        try:
            payload = None
            if self.command == "POST":
                if (self.headers.get("Origin") not in (None, f"http://{host}") or
                        self.headers.get_content_type() != "application/json" or
                        not 0 < int(self.headers.get("Content-Length", "0")) <= 20000):
                    self.send_json_response(400, {"error": "Invalid signaling request"})
                    return
                payload = self.read_json_body()
                if not isinstance(payload, dict):
                    raise ValueError("Expected a signaling message")
            rows = CAMERA_FEED.exchange(self.headers.get("X-Camera-Feed-Key", ""), payload)
            self.send_json_response(200, {"sessions": rows})
        except (ValueError, TypeError) as error:
            self.send_json_response(400, {"error": str(error)})

    def do_POST(self):
        parsed_path = urlparse(self.path)
        if parsed_path.path == SIGNAL_PATH:
            self.serve_camera_signaling()
            return
        if parsed_path.path == "/api/camera":
            try:
                payload = self.read_json_body()
                camera = CAMERA_CONTROL.update(payload)
                if payload.get('mode') == 'webcam':
                    APP_STATS.set_queue_active(False)
                self.send_json_response(200, {**camera, "queue": APP_STATS.queue_snapshot()})
            except (ValueError, TypeError) as error:
                self.send_api_error(error)
            return
        if parsed_path.path == "/api/queue":
            try:
                payload = self.read_json_body()
                queue = queue_action(payload, APP_STATS, CAMERA_CONTROL, OVERLAY_STATE, should_trigger_popup_from_riot_check)
                self.send_json_response(200, queue)
            except ValueError as error:
                self.send_api_error(error)
            return
        if parsed_path.path == "/api/camera/progress":
            try:
                payload = self.read_json_body()
                stats = camera_progress(payload, APP_STATS, CAMERA_CONTROL, OVERLAY_STATE)
                self.send_json_response(200, stats)
            except (ValueError, TypeError) as error:
                self.send_api_error(error)
            return
        if parsed_path.path == "/api/test-rule":
            try:
                payload = self.read_json_body()
                result = SUPPORT_SERVICE.preview(payload.get("source"), payload.get("amount", 1), payload.get("currency"))
                self.send_json_response(200, {"test_only": True, **result})
            except (ValueError, TypeError, AttributeError) as error:
                self.send_api_error(ValueError("Invalid test input") if not isinstance(error, ValueError) else error)
            return
        if parsed_path.path == "/api/settings":
            try:
                values = self.read_json_body()
                old_twitch = (APP_CONFIG.get("subs_enabled"), APP_CONFIG.get("bits_enabled"))
                APP_CONFIG.update(values)
                SUPPORT_SERVICE.start()
                if old_twitch != (APP_CONFIG.get("subs_enabled"), APP_CONFIG.get("bits_enabled")):
                    TWITCH_SERVICE.reconfigure()
                self.send_json_response(200, {"ok": True, "settings": APP_CONFIG.public()})
            except ValueError as error:
                self.send_api_error(error)
            return

        if parsed_path.path == "/api/stats":
            try:
                payload = self.read_json_body()
                stats = APP_STATS.set_counters(
                    owed=payload.get("owed_squats"),
                    completed=payload.get("completed_squats"),
                )
                OVERLAY_STATE.publish(stats)
                self.send_json_response(200, {"ok": True, **APP_STATS.control_snapshot()})
            except ValueError as error:
                self.send_api_error(error)
            return

        if parsed_path.path == "/api/twitch/disconnect":
            if self.headers.get_content_type() != "application/json":
                self.send_json_response(415, {"error": "Expected application/json"})
                return
            try:
                self.read_json_body()
                TWITCH_SERVICE.disconnect()
                self.send_json_response(200, {"settings": APP_CONFIG.public(),
                    "twitch": {**TWITCH_SERVICE.status, "auth_state": TWITCH_SERVICE.auth_state}})
            except OSError:
                self.send_api_error(ValueError("Could not save the local Twitch disconnect"))
            return

        if parsed_path.path == "/api/twitch/login":
            try:
                login = TWITCH_SERVICE.start_device_login()
                self.send_json_response(200, {"ok": True, **login})
            except Exception as error:
                self.send_api_error(error)
            return

        if parsed_path.path == "/api/riot/test":
            allowed, reason = should_trigger_popup_from_riot_check()
            self.send_json_response(200, {"ok": True, "allowed": allowed, "reason": reason})
            return

        if parsed_path.path == SQUAT_PROGRESS_PATH:
            raw_body = self.rfile.read(int(self.headers.get("Content-Length", "0")))
            try:
                progress_payload = json.loads(raw_body.decode("utf-8") or "{}")
            except json.JSONDecodeError:
                progress_payload = {}

            overlay_update = publish_overlay_progress(progress_payload)
            print(json.dumps({"squat_progress": overlay_update}), flush=True)
            self.send_json_response(200, {"ok": True, "overlay": overlay_update})
            return

        if parsed_path.path == SQUAT_COMPLETE_PATH:
            raw_body = self.rfile.read(int(self.headers.get("Content-Length", "0")))
            try:
                completion_payload = json.loads(raw_body.decode("utf-8") or "{}")
            except json.JSONDecodeError:
                completion_payload = {}

            release_result = release_soft_lock(completion_payload)
            overlay_update = publish_overlay_progress(
                dict(completion_payload, status="complete")
            )
            print(json.dumps({"soft_lock_released": release_result}), flush=True)
            self.send_json_response(
                200,
                {"ok": True, "soft_lock": release_result, "overlay": overlay_update},
            )
            return

        if parsed_path.path != CALLBACK_PATH:
            self.send_response(404)
            self.end_headers()
            return

        handle_callback(self, EVENTSUB_SECRET, process_eventsub_notification)


def main():
    from squat_capture.startup_check import dependency_errors, check_storage
    if dependency_errors():
        print("Startup blocked: missing / incompatible dependencies. Run scripts/start_wsl.sh or scripts/start_windows.ps1 to repair.", file=sys.stderr)
        return 1
    if not check_storage():
        print("Startup blocked: cannot write app data. Check directory permissions and free disk space.", file=sys.stderr)
        return 1
    try:
        server = ThreadingHTTPServer((HOST, PORT), EventSubHandler)
    except OSError:
        print(f"Cannot listen on {HOST}:{PORT}. Another instance may already be running. Check http://127.0.0.1:{PORT}/control, or stop the old instance. No process was stopped automatically.", file=sys.stderr)
        return 1
    TWITCH_SERVICE.start()
    SUPPORT_SERVICE.start()
    print(
        json.dumps(
            {
                "listening": True,
                "host": HOST,
                "port": PORT,
                "path": CALLBACK_PATH,
                "channel": APP_CONFIG.get("broadcaster_login") or BROADCASTER_LOGIN,
                "reward_title": APP_CONFIG.get("target_reward_title") or TARGET_REWARD_TITLE,
                "reward_id": APP_CONFIG.get("target_reward_id") or TARGET_REWARD_ID,
                "popup_path": POPUP_PATH,
                "overlay_path": OVERLAY_PATH,
                "overlay_url": f"http://127.0.0.1:{PORT}{OVERLAY_PATH}",
                "overlay_refresh_url": f"http://127.0.0.1:{PORT}{OVERLAY_REFRESH_PATH}",
                "overlay_key_url": f"http://127.0.0.1:{PORT}{OVERLAY_KEY_PATH}",
                "overlay_magenta_key_url": f"http://127.0.0.1:{PORT}{OVERLAY_MAGENTA_KEY_PATH}",
                "popup_open_url": POPUP_OPEN_URL,
                "auto_open_popup": AUTO_OPEN_POPUP,
                "soft_lock_enabled": SOFT_LOCK_ENABLED,
                "max_session_squats": MAX_SESSION_SQUATS,
                "control_url": f"http://127.0.0.1:{PORT}/control",
                "eventsub_transport": "websocket" if APP_CONFIG.get("twitch_access_token") else "setup_required",
                "legacy_webhook_enabled": bool(EVENTSUB_SECRET),
            }
        ),
        flush=True,
    )
    server.serve_forever()


if __name__ == "__main__":
    sys.exit(main())
