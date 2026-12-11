"""Short-lived WebRTC signaling for the local camera output."""
import re
import threading
import time


SIGNAL_PATH = "/api/camera-feed"
TOKEN_PATTERN = re.compile(r"[0-9a-f-]{36}", re.ASCII)


class CameraFeedSignaling:
    def __init__(self):
        self._lock = threading.Lock()
        self._sessions = {}

    def exchange(self, token, payload=None):
        if not TOKEN_PATTERN.fullmatch(token):
            raise ValueError("Invalid camera feed key")
        if payload is not None:
            if not isinstance(payload, dict) or not TOKEN_PATTERN.fullmatch(str(payload.get("id", ""))):
                raise ValueError("Invalid camera feed session")
            kind, sdp = payload.get("type"), payload.get("sdp")
            if kind not in ("offer", "answer") or not isinstance(sdp, str) or not sdp or len(sdp) > 16000:
                raise ValueError("Invalid WebRTC description")
        with self._lock:
            now = time.monotonic()
            for key, (_, expiry) in list(self._sessions.items()):
                if expiry <= now:
                    del self._sessions[key]
            if payload is not None:
                key = (token, payload["id"])
                existing = self._sessions.get(key)
                if kind == "answer" and not existing:
                    return []
                if not existing and len(self._sessions) >= 64:
                    raise ValueError("Too many camera feed sessions")
                record = dict(existing[0]) if existing else {"id": payload["id"]}
                record[kind] = {"type": kind, "sdp": sdp}
                self._sessions[key] = (record, now + 25)
            return [row.copy() for (owner, _), (row, _) in self._sessions.items() if owner == token]


CAMERA_FEED = CameraFeedSignaling()
