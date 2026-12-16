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


def posture(points):
    """Vertical shoulder/hip/knee positions relative to the camera frame."""
    def center(i):
        ys = [p.y for p in points[i:i+2] if visible(p)]
        return sum(ys) / len(ys) if ys else None
    return center(11), center(23), center(25)


class SquatSequence:
    MAX_OCCLUSION = 0.8
    FRAME_TIMEOUT = 0.7
    HOLD = 0.18
    FINISH_HOLD = 0.15
    MAX_BOTTOM = 5.0

    def __init__(self):
        self.reset()

    def reset(self):
        self.phase = "stand"
        self.candidate = None
        self.held = 0.0
        self.visible_samples = 0
        self.last_frame = self.last_valid = None
        self.standing = self.bottom_at = None

    def motion(self, angle, body):
        # Angle-only inputs are retained for the detector demo and legacy readers.
        if body is None:
            return "up" if angle >= 155 else "down" if angle <= 120 else "middle"
        shoulder, hip, knee = body
        if any(y is None or not isfinite(y) for y in body) or hip <= shoulder:
            return "invalid"
        if angle >= 155 and knee > hip:
            if self.phase == "up" and self.standing:
                top, span = self.standing
                if hip > top + .22 * span:
                    return "middle"
            return "up"
        if self.standing:
            top, span = self.standing
            # Require actual hip descent, hip near knee height and a visible
            # upright torso. A seated right angle alone is insufficient.
            if (angle <= 85 and hip - top >= .32 * span and
                    knee - hip <= .24 * span and hip - shoulder >= .42 * span):
                return "down"
        return "middle"

    def update(self, angle, now, *, occluded=False, body=None):
        if not isfinite(now) or (angle is not None and not isfinite(angle)):
            self.reset()
            return False
        if self.last_frame is not None and not 0 < now - self.last_frame <= self.FRAME_TIMEOUT:
            self.reset()
        if self.last_valid is not None and now - self.last_valid > self.MAX_OCCLUSION:
            self.reset()
        if self.bottom_at is not None and now - self.bottom_at > self.MAX_BOTTOM:
            self.reset()

        previous = self.last_frame
        self.last_frame = now
        if angle is None:
            if not occluded:
                self.reset()
            else:
                self.visible_samples = 0
            return False

        pose = self.motion(angle, body)
        if pose == "invalid":
            self.reset()
            return False
        if pose != self.candidate:
            self.candidate, self.held = pose, 0.0
            self.visible_samples = 0
        elif previous == self.last_valid:
            # Only adjacent, visible samples establish a stable pose.
            self.held += now - previous
        self.last_valid = now
        self.visible_samples += 1
        # At 12.5 Hz three visible frames span 160 ms. Accept a fully tracked
        # return before a cut, but never shorten the descent or bridge a gap.
        finish = (self.phase == "up" and pose == "up" and body is not None
                  and self.standing and self.visible_samples >= 3)
        if self.held < (self.FINISH_HOLD if finish else self.HOLD):
            return False
        if pose == "up" and body is not None:
            self.standing = (body[1], body[1] - body[0])
        if self.phase == "stand" and pose == "up":
            self.phase = "down"
        elif self.phase == "down" and pose == "down":
            self.phase = "up"
            self.bottom_at = now
        elif self.phase == "up" and pose == "up":
            self.phase = "down"
            self.bottom_at = None
            return True
        return False
