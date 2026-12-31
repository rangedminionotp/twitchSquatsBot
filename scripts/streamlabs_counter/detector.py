"""Track a standing baseline, knee flexion with hip descent, then a full return."""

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


def _angle(a, b):
    size = hypot(*a) * hypot(*b)
    if not size or not isfinite(size):
        return None
    cosine = sum(x*y for x, y in zip(a, b)) / size
    return degrees(acos(max(-1, min(1, cosine))))


def knee_angles(points, width, height, world=()):
    """Use the same visible leg for the image and the model's 3D estimate."""
    if not points or len(points) < 29 or not all(visible(points[index]) for index in (11, 12)):
        return None, None
    legs = [leg for leg in ((23, 25, 27), (24, 26, 28)) if all(visible(points[i]) for i in leg)]
    if not legs:
        return None, None
    leg = max(legs, key=lambda side: min(points[i].visibility for i in side))
    hip, knee, ankle = (points[i] for i in leg)
    ax, ay = (hip.x - knee.x) * width, (hip.y - knee.y) * height
    bx, by = (ankle.x - knee.x) * width, (ankle.y - knee.y) * height
    projected = _angle((ax, ay), (bx, by))
    if projected is None or not world or len(world) <= leg[-1]:
        return projected, None
    hip, knee, ankle = (world[i] for i in leg)
    return projected, _angle((hip.x - knee.x, hip.y - knee.y, hip.z - knee.z),
                             (ankle.x - knee.x, ankle.y - knee.y, ankle.z - knee.z))


def knee_angle(points, width, height):
    return knee_angles(points, width, height)[0]


def posture(points):
    """Vertical shoulder/hip/knee positions relative to the camera frame."""
    def center(i):
        ys = [p.y for p in points[i:i+2] if visible(p)]
        return sum(ys) / len(ys) if ys else None
    return center(11), center(23), center(25)


def front_view(points, width, height):
    """Both thighs must be trackable when a frontal view hides knee flexion."""
    if not points or len(points) < 27 or not all(
            visible(points[i]) for i in (11, 12, 23, 24, 25, 26)):
        return False
    shoulder, hip, _ = posture(points)
    span = hip - shoulder
    shoulder_width, hip_width, stance = (
        abs(points[i].x - points[i+1].x) * width / height for i in (11, 23, 25))
    return (span > .08 and shoulder_width >= .42 * span and hip_width >= .22 * span
            and stance >= .85 * hip_width
            and abs(points[25].y - points[26].y) <= .18 * span)


class SquatSequence:
    MAX_OCCLUSION = 0.8
    FRAME_TIMEOUT = 0.7
    HOLD = 0.18
    FINISH_HOLD = 0.15
    MAX_BOTTOM = 5.0
    MAX_DESCENT = 3.0

    def __init__(self):
        self.reset()

    def reset(self):
        self.phase = "stand"
        self.candidate = None
        self.held = 0.0
        self.visible_samples = 0
        self.last_frame = self.last_valid = None
        self.standing = self.bottom_at = None
        self.thigh = None
        self.front_stance = False
        self.descending_at = None

    def observe(self, pose, angle, now):
        """Use identical pose signals for a camera frame and offline replay."""
        return self.update(angle, now, occluded=getattr(pose, "occluded", False),
                           body=getattr(pose, "body", None), frontal=getattr(pose, "frontal", False),
                           spatial_angle=getattr(pose, "spatial_angle", None))

    def record_stance(self, body, frontal):
        shoulder, hip, knee = body
        # Do not let a slow descent move the reference down a little each frame.
        if self.standing and self.phase != "up" and hip > self.standing[0]:
            return
        span = hip - shoulder
        self.standing = hip, span
        thigh = knee - hip
        self.thigh = thigh if thigh >= .45 * span else None
        self.front_stance = frontal and self.thigh is not None

    def motion(self, angle, body, frontal, now, spatial_angle):
        # Angle-only inputs are retained for the detector demo and legacy readers.
        if body is None:
            if self.standing is not None:
                return "invalid"
            return "up" if angle >= 155 else "down" if angle <= 120 else "middle"
        shoulder, hip, knee = body
        if any(y is None or not isfinite(y) for y in body) or hip <= shoulder:
            return "invalid"
        upright = (angle is not None and angle >= 155 and knee > hip
                   and (spatial_angle is None or spatial_angle >= 140))
        if not self.standing:
            return "up" if upright else "middle"
        top, span = self.standing
        drop = (hip - top) / span
        # A frontal knee can still project as straight during the descent.
        # Never follow the hips down by redefining standing mid-rep.
        if upright and drop <= .22:
            return "up"
        # Start timing the return a frame early at low FPS. This alone cannot
        # finish a rep: update still requires a fully extended visible knee.
        if (self.phase == "up" and self.thigh and abs(drop) <= .12
                and knee - hip >= .80 * self.thigh and angle is not None and angle >= 143
                and spatial_angle is not None and spatial_angle >= 140):
            return "up"
        if self.phase != "down":
            return "middle"
        if spatial_angle is not None and spatial_angle >= 140:
            return "middle"
        torso = (hip - shoulder) / span
        if (angle is not None and angle <= 85 and drop >= .32
                and knee - hip <= .24 * span and torso >= .42):
            return "down"
        if not self.thigh:
            return "middle"
        gap = (knee - hip) / self.thigh
        # A less acute projected angle needs an observed bend on the way down
        # plus a substantial drop of both hips and shoulders, relative to size.
        bent = angle is not None and (angle < 150 or spatial_angle is not None)
        if bent and drop >= .15 and .40 < gap < .88 and self.descending_at is None:
            self.descending_at = now
        if not self.tracking_descent(now):
            return "middle"
        if (drop >= .46 and shoulder - (top - span) >= .32 * span
                and torso >= .55 and -.45 <= gap <= .40):
            if frontal and self.front_stance and (angle is None or angle <= 135):
                return "down"
            if angle is not None and spatial_angle is not None and spatial_angle <= 115:
                return "down"
        return "middle"

    def tracking_descent(self, now):
        return self.descending_at is not None and now - self.descending_at <= self.MAX_DESCENT

    def update(self, angle, now, *, occluded=False, body=None, frontal=False, spatial_angle=None):
        if not isfinite(now) or any(a is not None and not (0 <= a <= 180) for a in (angle, spatial_angle)):
            self.reset()
            return False
        if self.last_frame is not None and not 0 < now - self.last_frame <= self.FRAME_TIMEOUT:
            self.reset()
        # A tracked frontal bottom can bridge a briefly hidden ankle, but
        # never establish standing, finish a rep or bridge lost knees.
        if self.last_valid is not None and now - self.last_valid > self.MAX_OCCLUSION:
            self.reset()
        if self.bottom_at is not None and now - self.bottom_at > self.MAX_BOTTOM:
            self.reset()

        previous = self.last_frame
        self.last_frame = now
        tracked = (frontal and body is not None and self.front_stance and occluded
                   and self.tracking_descent(now))
        if angle is None and not tracked:
            if not occluded:
                self.reset()
            else:
                self.visible_samples = 0
            return False

        pose = self.motion(angle, body, frontal, now, spatial_angle)
        if pose == "invalid":
            self.reset()
            return False
        if angle is None and pose != "down" and self.phase != "up":
            self.visible_samples = 0
            return False
        if pose != self.candidate:
            self.candidate, self.held = pose, 0.0
            self.visible_samples = 0
        elif previous == self.last_valid:
            # Only adjacent, visible samples establish a stable pose.
            self.held += now - previous
        self.last_valid = now
        self.visible_samples += 1
        hold = self.HOLD
        if self.phase == "up" and pose == "up" and self.standing:
            if angle < 155:
                return False
            # At low FPS accept two adjacent samples spanning the full hold
            # only when both angles and the restored hip height agree.
            extended = (self.visible_samples >= 2 and now - previous <= .25
                        and angle >= 160 and spatial_angle is not None and spatial_angle >= 155
                        and abs(body[1] - self.standing[0]) <= .15 * self.standing[1])
            if self.visible_samples >= 3 or extended:
                hold = self.FINISH_HOLD
        if self.held < hold:
            return False
        if pose == "up" and body is not None:
            self.descending_at = None
            self.record_stance(body, frontal)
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
