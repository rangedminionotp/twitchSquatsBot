"""Windows squat detection with a bounded pause for partial leg occlusion."""

from math import acos, degrees, hypot, isfinite


def visible(point):
    return 0 <= point.x <= 1 and 0 <= point.y <= 1 and (point.visibility or 0) > 0.6


def leg_occluded(points):
    """Only bridge a missing angle while the torso and a knee stay in view."""
    return bool(points and len(points) >= 29
                and all(visible(points[i]) for i in (11, 12, 23, 24))
                and any(visible(points[i]) for i in (25, 26))
                and not any(visible(points[k]) and visible(points[a])
                            for k, a in ((25, 27), (26, 28))))


def knee_angle(points, width, height):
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
    MAX_OCCLUSION = 0.8
    FRAME_TIMEOUT = 0.7
    HOLD = 0.18

    def __init__(self):
        self.reset()

    def reset(self):
        self.phase = "stand"
        self.candidate = None
        self.held = 0.0
        self.last_frame = self.last_valid = None

    def update(self, angle, now, *, occluded=False):
        if not isfinite(now) or (angle is not None and not isfinite(angle)):
            self.reset()
            return False
        if self.last_frame is not None and not 0 < now - self.last_frame <= self.FRAME_TIMEOUT:
            self.reset()
        if self.last_valid is not None and now - self.last_valid > self.MAX_OCCLUSION:
            self.reset()

        previous = self.last_frame
        self.last_frame = now
        if angle is None:
            if not occluded:
                self.reset()
            return False

        pose = "up" if angle >= 155 else "down" if angle <= 120 else "middle"
        if pose != self.candidate:
            self.candidate, self.held = pose, 0.0
        elif previous == self.last_valid:
            # Only adjacent, visible samples establish a stable pose.
            self.held += now - previous
        self.last_valid = now
        if self.held < self.HOLD:
            return False
        if self.phase == "stand" and pose == "up":
            self.phase = "down"
        elif self.phase == "down" and pose == "down":
            self.phase = "up"
        elif self.phase == "up" and pose == "up":
            self.phase = "down"
            return True
        return False
