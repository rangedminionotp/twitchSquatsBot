"""Keep the angle and timing thresholds aligned with static/cloud/capture-core.mjs."""

from math import acos, degrees, hypot, isfinite


def knee_angle(points, width, height):
    def visible(point):
        return 0 <= point.x <= 1 and 0 <= point.y <= 1 and (point.visibility or 0) > 0.6

    if not points or len(points) < 29 or not all(visible(points[index]) for index in (11, 12)):
        return None
    legs = [[points[index] for index in side] for side in ((23, 25, 27), (24, 26, 28))]
    legs = [leg for leg in legs if all(map(visible, leg))]
    if not legs:
        return None
    hip, knee, ankle = max(legs, key=lambda leg: min(point.visibility for point in leg))
    ax, ay = (hip.x - knee.x) * width, (hip.y - knee.y) * height
    bx, by = (ankle.x - knee.x) * width, (ankle.y - knee.y) * height
    size = hypot(ax, ay) * hypot(bx, by)
    return degrees(acos(max(-1, min(1, (ax * bx + ay * by) / size)))) if size else None


class SquatSequence:
    def __init__(self):
        self.reset()

    def reset(self):
        self.phase = "stand"
        self.candidate = None
        self.since = self.last = 0

    def update(self, angle, now):
        if angle is None or not isfinite(angle):
            self.reset()
            return False
        if now - self.last > 0.7:
            self.reset()
        self.last = now
        pose = "up" if angle >= 155 else "down" if angle <= 120 else "middle"
        if pose != self.candidate:
            self.candidate, self.since = pose, now
        if now - self.since < 0.18:
            return False
        if self.phase == "stand" and pose == "up":
            self.phase = "down"
        elif self.phase == "down" and pose == "down":
            self.phase = "up"
        elif self.phase == "up" and pose == "up":
            self.phase = "down"
            return True
        return False
