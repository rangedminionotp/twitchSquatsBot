import threading
import time


class ChallengeOverlayState:
    def __init__(self):
        self.condition = threading.Condition()
        self.sequence = 0
        self.state = {
            "status": "idle",
            "locked": False,
            "user_login": None,
            "user_name": None,
            "reward_title": None,
            "squat_count": 0,
            "squat_target": 0,
            "message": "Waiting for a channel point redeem.",
            "updated_at": time.time(),
        }

    def publish(self, updates):
        with self.condition:
            self.sequence += 1
            self.state.update(updates)
            self.state["sequence"] = self.sequence
            self.state["updated_at"] = time.time()
            snapshot = dict(self.state)
            self.condition.notify_all()
            return snapshot

    def snapshot(self):
        with self.condition:
            snapshot = dict(self.state)
            snapshot["sequence"] = self.sequence
            return snapshot

    def wait_for_next(self, last_seen_sequence, timeout=25.0):
        with self.condition:
            if self.sequence > last_seen_sequence:
                return dict(self.state)

            self.condition.wait(timeout)
            if self.sequence > last_seen_sequence:
                return dict(self.state)
            return None
