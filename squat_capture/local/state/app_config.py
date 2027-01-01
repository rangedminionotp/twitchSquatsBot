import json
import os
from pathlib import Path
from threading import RLock
from squat_capture.shared.support.support_events import SUPPORT_DEFAULTS, validate_support_settings


# Public identifier for Squat Capture, not a client secret.
TWITCH_CLIENT_ID = "hjfh8olacuo9dwyrwgbiqmkzsk92ri"

DEFAULTS = {
    "setup_camera_confirmed": "0",
    "setup_obs_confirmed": "0",
    "setup_dismissed": "0",
    **SUPPORT_DEFAULTS,
    "twitch_client_id": TWITCH_CLIENT_ID,
    "broadcaster_avatar": "",
    "twitch_access_token": "",
    "twitch_refresh_token": "",
    "twitch_disconnected": "0",
    "broadcaster_id": "",
    "broadcaster_login": "",
    "target_reward_id": "",
    "target_reward_title": "",
    "stream_challenge_limit": "0",
    "riot_api_key": "",
    "riot_accounts": "",
    "riot_platform_region": "na1",
    "riot_routing_region": "americas",
    "riot_check_enabled": "0",
}


class AppConfig:
    """Small persistent config store. Environment variables remain supported."""

    def __init__(self):
        root = Path(os.environ.get("SQUAT_CAPTURE_DATA_DIR", Path.home() / ".squat-capture"))
        self.path = root / "config.json"
        self._lock = RLock()
        self._twitch_generation = 0
        self._data = dict(DEFAULTS)
        self.load()

    def load(self):
        with self._lock:
            try:
                loaded = json.loads(self.path.read_text(encoding="utf-8"))
                if isinstance(loaded, dict):
                    self._data.update({key: loaded.get(key, value) for key, value in DEFAULTS.items()})
            except (OSError, ValueError):
                pass
            env_map = {
                "twitch_client_id": "TWITCH_CLIENT_ID",
                "twitch_access_token": "TWITCH_ACCESS_TOKEN",
                "twitch_refresh_token": "TWITCH_REFRESH_TOKEN",
                "broadcaster_id": "TWITCH_BROADCASTER_ID",
                "broadcaster_login": "TWITCH_BROADCASTER_LOGIN",
                "target_reward_id": "TARGET_REWARD_ID",
                "target_reward_title": "TARGET_REWARD_TITLE",
                "riot_api_key": "RIOT_API_KEY",
                "riot_accounts": "RIOT_ACCOUNTS",
                "riot_platform_region": "RIOT_PLATFORM_REGION",
                "riot_routing_region": "RIOT_ROUTING_REGION",
                "riot_check_enabled": "RIOT_CHECK_ENABLED",
            }
            for key, env_name in env_map.items():
                if env_name in os.environ:
                    self._data[key] = os.environ[env_name]
            if self._data["twitch_disconnected"] == "1":
                self._clear_twitch_fields()
            if not self._data["twitch_client_id"]:
                self._data["twitch_client_id"] = TWITCH_CLIENT_ID

    def get(self, key, default=""):
        with self._lock:
            return self._data.get(key, default)

    def public(self):
        with self._lock:
            result = dict(self._data)
            result["twitch_access_token"] = "" if not result["twitch_access_token"] else "configured"
            result["twitch_refresh_token"] = "" if not result["twitch_refresh_token"] else "configured"
            result["riot_api_key"] = "" if not result["riot_api_key"] else "configured"
            for key in ("streamlabs_token", "streamelements_token"):
                result[key] = "configured" if result[key] else ""
            return result

    def update(self, values):
        with self._lock:
            values = validate_support_settings(values, self._data)
            if "stream_challenge_limit" in values:
                raw = str(values["stream_challenge_limit"]).strip()
                if not raw.isascii() or not raw.isdecimal() or len(raw) > 6 or int(raw) > 100000:
                    raise ValueError("Challenge limit must be a whole number from 0 to 100,000")
                values["stream_challenge_limit"] = str(int(raw))
            for key in DEFAULTS:
                if key in values and key not in ("twitch_access_token", "twitch_refresh_token", "twitch_disconnected"):
                    if key in ("riot_api_key", "streamlabs_token", "streamelements_token") and values[key] == "configured":
                        continue
                    self._data[key] = str(values[key] or "").strip()
            self._save()

    def twitch_generation(self):
        with self._lock:
            return self._twitch_generation

    def _clear_twitch_fields(self):
        for key in ("twitch_access_token", "twitch_refresh_token", "broadcaster_id", "broadcaster_login", "broadcaster_avatar"):
            self._data[key] = ""

    def disconnect_twitch(self):
        with self._lock:
            previous = dict(self._data)
            self._clear_twitch_fields()
            self._data["twitch_disconnected"] = "1"
            try:
                self._save()
            except OSError:
                self._data = previous
                raise
            self._twitch_generation += 1

    def update_tokens(self, access_token, refresh_token="", *, generation=None):
        with self._lock:
            if generation is not None and generation != self._twitch_generation:
                return False
            self._data["twitch_access_token"] = access_token
            self._data["twitch_disconnected"] = "0"
            if refresh_token:
                self._data["twitch_refresh_token"] = refresh_token
            self._save()
            return True

    def update_identity(self, user, *, generation=None):
        with self._lock:
            if generation is not None and generation != self._twitch_generation:
                return False
            self._data["broadcaster_id"] = str(user.get("id", ""))
            self._data["broadcaster_login"] = str(user.get("login", ""))
            self._data["broadcaster_avatar"] = str(user.get("profile_image_url", ""))
            self._save()
            return True

    def _save(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        temp = self.path.with_suffix(".tmp")
        temp.write_text(json.dumps(self._data, indent=2, ensure_ascii=False), encoding="utf-8")
        temp.replace(self.path)


APP_CONFIG = AppConfig()
