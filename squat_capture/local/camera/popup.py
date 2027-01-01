import json
import subprocess
import threading
import time


class PopupState:
    def __init__(self, limit, resolve_target):
        self.limit = limit
        self.resolve_target = resolve_target
        self.condition = threading.Condition()
        self.current_job = None
        self.sequence = 0
        self.last_popup_opened_at = 0.0
        self.last_popup_connected_at = 0.0
        self.session_squats_accepted = 0
        self.current_squat_count = 0
        self.current_squat_target = 0
        self.last_progress_at = 0.0

    def remaining_session_squats(self):
        if self.limit <= 0:
            return None
        return max(0, self.limit - self.session_squats_accepted)

    def can_accept(self, squat_target):
        remaining = self.remaining_session_squats()
        if remaining is None:
            return True, "session_limit_disabled", None
        if squat_target <= remaining:
            return True, "within_session_limit", remaining
        return False, "session_squat_limit_reached", remaining

    def publish(self, redemption):
        with self.condition:
            squat_target = self.resolve_target(redemption.get("reward_title"))
            can_accept, reason, remaining = self.can_accept(squat_target)
            if not can_accept:
                return None, {
                    "accepted": False,
                    "reason": reason,
                    "requested_squats": squat_target,
                    "session_squats_accepted": self.session_squats_accepted,
                    "max_session_squats": self.limit,
                    "remaining_session_squats": remaining,
                }

            self.sequence += 1
            payload = dict(redemption)
            payload["sequence"] = self.sequence
            payload["squat_target"] = squat_target
            self.session_squats_accepted += squat_target
            payload["session_squats_accepted"] = self.session_squats_accepted
            payload["queue_squat_target"] = self.session_squats_accepted
            payload["max_session_squats"] = self.limit
            payload["remaining_session_squats"] = self.remaining_session_squats()
            self.current_squat_target = self.session_squats_accepted
            self.current_job = payload
            self.condition.notify_all()
            return payload, {
                "accepted": True,
                "reason": reason,
                "requested_squats": squat_target,
                "session_squats_accepted": self.session_squats_accepted,
                "queue_squat_target": self.session_squats_accepted,
                "max_session_squats": self.limit,
                "remaining_session_squats": self.remaining_session_squats(),
            }

    def record_progress(self, progress_payload, squat_target=None):
        with self.condition:
            try:
                squat_count = max(0, int(progress_payload.get("squat_count", 0)))
            except (TypeError, ValueError):
                squat_count = self.current_squat_count

            if squat_target is None:
                reported_target = progress_payload.get("squat_target", self.current_squat_target)
                try:
                    squat_target = int(reported_target)
                except (TypeError, ValueError):
                    squat_target = self.current_squat_target

            squat_target = max(
                0,
                int(squat_target or 0),
                int(self.session_squats_accepted or 0),
                int(self.current_squat_target or 0),
            )
            self.current_squat_count = min(squat_count, squat_target) if squat_target else squat_count
            self.current_squat_target = squat_target
            self.last_progress_at = time.time()
            return {
                "squat_count": self.current_squat_count,
                "squat_target": self.current_squat_target,
                "progress_updated_at": self.last_progress_at,
            }

    def progress_snapshot(self):
        with self.condition:
            return {
                "squat_count": self.current_squat_count,
                "squat_target": self.current_squat_target,
                "progress_updated_at": self.last_progress_at,
            }

    def wait_for_next(self, last_seen_sequence, timeout=30.0):
        with self.condition:
            self.last_popup_connected_at = time.time()
            if self.current_job and self.current_job["sequence"] > last_seen_sequence:
                return self.current_job

            self.condition.wait(timeout)
            self.last_popup_connected_at = time.time()
            if self.current_job and self.current_job["sequence"] > last_seen_sequence:
                return self.current_job
            return None


def open_popup(camera, popup, enabled, url):
    if camera.snapshot()["page_connected"]:
        return
    if not enabled:
        return

    now = time.time()
    if now - popup.last_popup_connected_at < 20:
        return

    if now - popup.last_popup_opened_at < 2:
        return

    open_commands = [
        ["explorer.exe", url],
        ["wslview", url],
        ["xdg-open", url],
        ["open", url],
    ]
    errors = []
    for command in open_commands:
        try:
            subprocess.Popen(
                command,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            popup.last_popup_opened_at = now
            print(
                json.dumps({"popup_opened": True, "command": command[0], "url": url}),
                flush=True,
            )
            return
        except OSError as error:
            errors.append(f"{command[0]}:{error}")

    print(
        json.dumps(
            {
                "popup_open_error": "no_supported_open_command",
                "attempts": errors,
                "url": url,
            }
        ),
        flush=True,
    )
