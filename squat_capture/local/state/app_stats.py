import json
import os
import copy
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from threading import RLock


class PersistentStats:
    """Durable, deduplicated squat totals keyed by capture-page session."""

    def __init__(self):
        root = Path(os.environ.get("SQUAT_CAPTURE_DATA_DIR", Path.home() / ".squat-capture"))
        self.path = root / "stats.json"
        self._lock = RLock()
        self._data = {
            "schema_version": 3,
            "owed_squats": 0,
            "completed_squats": 0,
            "stream_id": "",
            "stream_completed": 0,
            "stream_added": 0,
            "stream_support": [],
            "stream_challenge_added": 0,
            "viewer_paid_contributions": {},
            "viewer_redemption_contributions": {},
            "last_stream_completed": None,
            "capture_sessions": {},
            "support_events": {},
            "activity": [],
            "redemption_queue": [],
            "redemption_ids": {},
            "queue_runs": [],
        }
        self._load()
        self._stream_status = "unknown"
        self._queue_active = False
        self._broadcast_completion = None

    def _load(self):
        try:
            loaded = json.loads(self.path.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                if int(loaded.get("schema_version", 1)) < 2:
                    # The original counter was presented as the amount owed.
                    self._data["owed_squats"] = max(0, int(loaded.get("lifetime_squats", 0)))
                else:
                    self._data["owed_squats"] = max(0, int(loaded.get("owed_squats", 0)))
                    self._data["completed_squats"] = max(0, int(loaded.get("completed_squats", 0)))
                sessions = loaded.get("capture_sessions", {})
                for key, kind in (("redemption_queue", list), ("redemption_ids", dict), ("queue_runs", list)):
                    if isinstance(loaded.get(key), kind):
                        self._data[key] = loaded[key]
                if isinstance(loaded.get("activity"), list):
                    self._data["activity"] = loaded["activity"][-100:]
                self._data["stream_id"] = str(loaded.get("stream_id", ""))
                self._data["stream_completed"] = max(0, int(loaded.get("stream_completed", 0)))
                self._data["stream_added"] = max(0, int(loaded.get("stream_added", 0)))
                self._data["stream_challenge_added"] = max(0, int(loaded.get("stream_challenge_added", 0)))
                for key in ("viewer_paid_contributions", "viewer_redemption_contributions", "viewer_contributions"):
                    if isinstance(loaded.get(key), dict):
                        # Older builds wrote both sources into one total. Retain it for
                        # reference, but never attribute an unidentified split to either ledger.
                        self._data[key] = loaded[key]
                if isinstance(loaded.get("stream_support"), list):
                    self._data["stream_support"] = loaded["stream_support"]
                last_completed = loaded.get("last_stream_completed")
                if type(last_completed) is int and last_completed >= 0:
                    self._data["last_stream_completed"] = last_completed
                if isinstance(loaded.get("support_events"), dict):
                    self._data["support_events"] = loaded["support_events"]
                if isinstance(sessions, dict):
                    self._data["capture_sessions"] = sessions
        except (OSError, TypeError, ValueError):
            pass

    def _audit(self, kind, amount, reason):
        self._data["activity"].append({"time": datetime.now(timezone.utc).isoformat(),
            "kind": kind, "amount": amount, "reason": reason})
        self._data["activity"] = self._data["activity"][-100:]

    def activity(self):
        with self._lock:
            return list(reversed(self._data["activity"]))

    def snapshot(self):
        with self._lock:
            return {
                "owed_squats": self._data["owed_squats"],
                "completed_squats": self._data["stream_completed"],
                "last_stream_completed": self._data["stream_completed"] if self._stream_status == "offline" and self._data["stream_id"] else self._data["last_stream_completed"],
                "stream_status": self._stream_status,
                "stream_id": self._data["stream_id"],
                # Compatibility for older capture/overlay pages during a restart.
                "lifetime_squats": self._data["completed_squats"],
            }

    def queue_snapshot(self):
        with self._lock:
            items = []
            for stored in self._data["redemption_queue"]:
                item = {key: stored[key] for key in ("id", "viewer", "title", "target", "done")}
                if stored.get("started") or stored["done"]:
                    item["started"] = True
                if stored.get("rep_effects"):
                    item["can_undo_rep"] = True
                items.append(item)
            return {"items": items, "active": self._queue_active,
                    "run": self._data["queue_runs"][-1] if self._queue_active and self._data["queue_runs"] else None}

    def _credit_viewer(self, records, contribution, amount):
        key = contribution.get("viewer_key")
        if key and amount:
            previous = records.get(key, {})
            records[key] = {"viewer": contribution["viewer"], "total": previous.get("total", 0) + amount}

    def enqueue(self, redemption_id, viewer, title, target, *, manual=False, contribution=None, stream_limit=0):
        """Queue an immediate challenge without increasing future owed reps."""
        if not redemption_id or not isinstance(target, int) or not 1 <= target <= 1000000:
            raise ValueError("Invalid redemption")
        with self._lock:
            if redemption_id in self._data["redemption_ids"]:
                return self.queue_snapshot()
            before = copy.deepcopy(self._data)
            self._data["redemption_ids"][redemption_id] = True
            accepted = target
            if not manual and contribution:
                self._credit_viewer(self._data["viewer_redemption_contributions"], contribution, target)
                if self._stream_status == "live" and self._data["stream_id"]:
                    if stream_limit:
                        accepted = min(target, max(0, stream_limit - self._data["stream_challenge_added"]))
                    self._data["stream_challenge_added"] += accepted
            if accepted:
                self._data["redemption_queue"].append({"id": redemption_id, "viewer": viewer, "title": title, "target": accepted, "done": 0})
            reason = "Challenge queued; total owed unchanged" if accepted == target else f"Stream cap: {accepted} of {target} queued; full Channel Points credit recorded"
            self._audit("manual_set" if manual else "redemption", accepted, reason)
            try:
                self._save()
            except OSError:
                self._data = before
                raise
            return self.queue_snapshot()

    def set_queue_active(self, active):
        with self._lock:
            if active and not self._data["redemption_queue"]:
                raise ValueError("Queue is empty")
            if active and not self._queue_active:
                head = self._data["redemption_queue"][0]
                previous_started = head.get("started")
                head["started"] = True
                self._data["queue_runs"].append(uuid.uuid4().hex)
                try:
                    self._save()
                except OSError:
                    self._data["queue_runs"].pop()
                    if previous_started is None:
                        head.pop("started", None)
                    else:
                        head["started"] = previous_started
                    raise
            self._queue_active = bool(active)
            return self.queue_snapshot()

    def record_count(self, capture_session_id, count, queue_run=None):
        if not capture_session_id:
            return self.snapshot()
        try:
            count = max(0, int(count))
        except (TypeError, ValueError):
            return self.snapshot()

        with self._lock:
            sessions = self._data["capture_sessions"]
            previous = max(0, int(sessions.get(capture_session_id, 0)))
            if count > previous:
                before = copy.deepcopy(self._data)
                was_active = self._queue_active
                completed_set = None
                delta = count - previous
                self._data["completed_squats"] += delta
                if self._stream_status == "live":
                    self._data["stream_completed"] += delta
                paid = min(delta, self._data["owed_squats"])
                self._data["owed_squats"] -= paid
                sessions[capture_session_id] = count
                self._audit("capture", delta, "Reps completed; owed reduced (minimum zero)")
                if queue_run and queue_run in self._data["queue_runs"]:
                    remaining = delta
                    while remaining and self._data["redemption_queue"]:
                        head = self._data["redemption_queue"][0]
                        used = min(remaining, head["target"] - head["done"])
                        corrections = head.setdefault("rep_effects", [])
                        stream_id = self._data["stream_id"] if self._stream_status == "live" else None
                        corrections.extend([i < paid, stream_id] for i in range(max(0, used - 100), used))
                        del corrections[:-100]
                        paid = max(0, paid - used)
                        head["done"] += used
                        remaining -= used
                        if head["done"] == head["target"]:
                            completed_set = {key: head[key] for key in ("id", "done", "target")}
                            self._audit("queue_complete", head["target"], "Queued challenge completed")
                            self._data["redemption_queue"].pop(0)
                            if self._queue_active and self._data["redemption_queue"]:
                                self._data["redemption_queue"][0]["started"] = True
                    if not self._data["redemption_queue"]:
                        self._queue_active = False
                # Keep the persistence file bounded while retaining recent dedupe keys.
                if len(sessions) > 100:
                    for old_key in list(sessions)[:-100]:
                        if not old_key.startswith('camera:'):
                            sessions.pop(old_key, None)
                try:
                    self._save()
                except OSError:
                    self._data = before
                    self._queue_active = was_active
                    raise
                if completed_set:
                    self._broadcast_completion = (completed_set, time.monotonic() + 3)
            return self.snapshot()

    def adjust_current_rep(self, item_id, delta):
        """Apply a manual rep or undo the last tracked rep of the selected set."""
        with self._lock:
            items = self._data["redemption_queue"]
            if not items or items[0]["id"] != item_id:
                raise ValueError("The current set changed. Try again.")
            head = items[0]
            if type(delta) is not int or delta not in (-1, 1):
                raise ValueError("Choose +1 or −1 rep")
            if delta == 1:
                if not self._queue_active:
                    raise ValueError("Start the set before counting reps")
                return self.record_count("manual:" + uuid.uuid4().hex, 1, self._data["queue_runs"][-1])
            if not head.get("rep_effects"):
                raise ValueError("There is no tracked rep to undo in this set")
            before = copy.deepcopy(self._data)
            paid, stream_id = head["rep_effects"].pop()
            head["done"] -= 1
            self._data["owed_squats"] += int(paid)
            self._data["completed_squats"] = max(0, self._data["completed_squats"] - 1)
            if stream_id is not None and stream_id == self._data["stream_id"]:
                self._data["stream_completed"] = max(0, self._data["stream_completed"] - 1)
            self._audit("manual_rep", -1, "Undid the last rep of the current set")
            try:
                self._save()
            except OSError:
                self._data = before
                raise
            return self.snapshot()

    def control_snapshot(self):
        with self._lock:
            rows = copy.deepcopy(self._data["stream_support"][::-1])
            for row in rows:
                key = row.pop("viewer_key", None)
                if key in self._data["viewer_paid_contributions"]:
                    row["lifetime_added"] = self._data["viewer_paid_contributions"][key]["total"]
            return {**self.snapshot(), "session_added": self._data["stream_added"],
                    "session_support": rows, "session_challenge_added": self._data["stream_challenge_added"]}

    def broadcast_snapshot(self):
        """Expose only the data rendered on the OBS overlay."""
        with self._lock:
            rows = self._data["stream_support"]
            leaders = {}
            for row in rows:
                name = row.get("viewer") or "Anonymous"
                group = leaders.setdefault(name.casefold(), {"viewer": name, "added": 0})
                group["added"] += row["added"]
            current = None
            mode = "standby"
            if self._data["redemption_queue"]:
                head = self._data["redemption_queue"][0]
                if self._queue_active or head.get("started") or head["done"]:
                    current = {key: head[key] for key in ("id", "done", "target")}
                    mode = "counting" if self._queue_active else "paused"
            completion = None
            if self._broadcast_completion:
                finished, deadline = self._broadcast_completion
                remaining_ms = round((deadline - time.monotonic()) * 1000)
                if remaining_ms > 0:
                    completion = {**finished, "remaining_ms": remaining_ms}
            latest = {key: rows[-1][key] for key in ("viewer", "added")} if rows else None
            stats = self.snapshot()
            return {key: stats[key] for key in ("owed_squats", "completed_squats", "last_stream_completed", "stream_id", "stream_status")} | {
                "current_set": current, "mode": mode, "completed_set": completion,
                "support_count": len(rows), "latest_support": latest, "session_added": self._data["stream_added"],
                "supporters": sorted(leaders.values(), key=lambda row: -row["added"])[:3],
            }

    def observe_stream(self, stream_id=None, status="unknown"):
        """A Twitch broadcast ID, not a browser/app restart, defines a session."""
        with self._lock:
            if status == "live" and stream_id and stream_id != self._data["stream_id"]:
                old_id, old_count = self._data["stream_id"], self._data["stream_completed"]
                old_last = self._data["last_stream_completed"]
                old_added, old_support = self._data["stream_added"], self._data["stream_support"]
                old_challenge_added = self._data["stream_challenge_added"]
                if old_id:
                    self._data["last_stream_completed"] = old_count
                self._data["stream_id"], self._data["stream_completed"] = stream_id, 0
                self._data["stream_added"], self._data["stream_support"] = 0, []
                self._data["stream_challenge_added"] = 0
                try:
                    self._save()
                except OSError:
                    self._data["stream_id"], self._data["stream_completed"] = old_id, old_count
                    self._data["last_stream_completed"] = old_last
                    self._data["stream_added"], self._data["stream_support"] = old_added, old_support
                    self._data["stream_challenge_added"] = old_challenge_added
                    raise
            self._stream_status = status
            return self.snapshot()

    def add_support(self, event_key, amount, *, contribution=None):
        """Commit the increment and replay guard together; retain IDs across restarts."""
        if not event_key or not isinstance(amount, int) or amount < 0:
            raise ValueError("Invalid support event")
        with self._lock:
            if event_key in self._data["support_events"]:
                return {**self.snapshot(), "support_added": False}
            old_owed = self._data["owed_squats"]
            old_activity = list(self._data["activity"])
            old_added, old_support = self._data["stream_added"], self._data["stream_support"]
            key = contribution.get("viewer_key") if contribution else None
            paid_contributions = self._data["viewer_paid_contributions"]
            old_credit = paid_contributions.get(key)
            self._data["owed_squats"] += amount
            if contribution:
                self._credit_viewer(paid_contributions, contribution, amount)
            if amount and self._stream_status == "live" and self._data["stream_id"]:
                self._data["stream_added"] += amount
                if contribution:
                    row = {**contribution, "added": amount, "time": datetime.now(timezone.utc).isoformat()}
                    self._data["stream_support"] = [*old_support, row]
            self._data["support_events"][event_key] = amount
            self._audit(event_key.split(":", 1)[0], amount, "Added to owed" if amount else "Below one configured unit")
            try:
                self._save()
            except OSError:
                self._data["owed_squats"] = old_owed
                del self._data["support_events"][event_key]
                self._data["activity"] = old_activity
                self._data["stream_added"], self._data["stream_support"] = old_added, old_support
                if key:
                    if old_credit is None:
                        paid_contributions.pop(key, None)
                    else:
                        paid_contributions[key] = old_credit
                raise
            return {**self.snapshot(), "support_added": True}

    def set_counters(self, owed=None, completed=None):
        updates = {}
        if owed is not None:
            updates["owed_squats"] = self._parse_counter(owed, "Owed counter")
        if completed is not None:
            updates["stream_completed"] = self._parse_counter(completed, "Session completed counter")
        if not updates:
            raise ValueError("Provide owed_squats or completed_squats")
        with self._lock:
            self._data.update(updates)
            self._audit("manual", 0, "Counters set: " + ", ".join(f"{key}={value}" for key, value in updates.items()))
            self._save()
            return self.snapshot()

    @staticmethod
    def _parse_counter(value, label):
        try:
            value = int(value)
        except (TypeError, ValueError) as error:
            raise ValueError(f"{label} must be a whole number") from error
        if value < 0:
            raise ValueError(f"{label} cannot be negative")
        return value

    def _save(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        temp = self.path.with_suffix(".tmp")
        temp.write_text(json.dumps(self._data, indent=2), encoding="utf-8")
        temp.replace(self.path)


APP_STATS = PersistentStats()
