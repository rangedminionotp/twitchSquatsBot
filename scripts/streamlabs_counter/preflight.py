"""One-shot, read-only pre-stream checks. No camera reader, tickets or counter sessions."""
import asyncio
from hashlib import sha256
from urllib.error import HTTPError

from .sync import credentials, send
from .watcher import streamlabs_running

MODEL_SHA256 = "59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a"


def cloud_checks(path):
    if not path.is_file():
        return [("Pairing", "Pair this PC first", False)]
    try:
        token = credentials(path)["token"]
    except (OSError, KeyError, TypeError, ValueError):
        return [("Pairing", "Pair this PC again", False)]
    try:
        data = send("status", token, {})
        if not isinstance(data, dict) or type(data.get("allowed")) is not bool:
            raise ValueError()
    except HTTPError as error:
        if error.code == 401:
            return [("Pairing", "Pair this PC again", False)]
        return [("Connection", "Service unavailable · Retry", False)]
    except (OSError, ValueError):
        return [("Connection", "Offline · Retry", False)]
    twitch = data.get("twitch")
    daily = data.get("daily_limit")
    enabled = data.get("sync_enabled", False if data.get("status") == "Sync off" else None)
    return [
        ("Pairing", "Connected", True),
        ("Twitch", {"live":"Live", "offline":"Waiting for stream", "reconnect":"Reconnect Twitch"}.get(
            twitch, "No recent status"), twitch == "live"),
        ("Daily limit", {"unset":"Set a daily limit", "ready":"Reps available", "reached":"Limit reached"}.get(
            daily, "Not verified"), daily == "ready"),
        ("Live sync", {True:"On", False:"Off · Test mode available"}.get(enabled, "Not verified"), enabled is True),
        ("Counter", str(data.get("status", "Unknown"))[:64], data["allowed"]),
    ]


async def inspect(camera, selected, model, path):
    try:
        devices = await asyncio.wait_for(camera.cameras(), timeout=12)
        found = selected and any(key == selected[0] for key, _ in devices)
        label = "Detected" if found else "Reconnect selected camera" if selected else "Select a camera"
    except Exception:
        found, label = False, "Could not list cameras"
    try:
        running = streamlabs_running()
        streamlabs = "Running" if running else "Open Streamlabs Desktop"
    except Exception:
        running, streamlabs = False, "Could not check process"
    try:
        valid = sha256(model.read_bytes()).hexdigest() == MODEL_SHA256
    except OSError:
        valid = False
    return [
        ("Camera", label, bool(found)),
        ("Pose model", "Verified" if valid else "Reinstall the counter", valid),
        ("Streamlabs", streamlabs, running),
        *cloud_checks(path),
    ]
