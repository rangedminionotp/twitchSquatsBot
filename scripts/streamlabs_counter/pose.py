"""Pose estimation shared by both Windows video backends."""
from pathlib import Path

from .detector import front_view, knee_angles, leg_occluded, posture


class Pose:
    def __init__(self, model_path: Path):
        import mediapipe as mp
        self.occluded = False
        self.body = None
        self.spatial_angle = None
        self.frontal = False
        self.mp = mp
        self.model = mp.tasks.vision.PoseLandmarker.create_from_options(
            mp.tasks.vision.PoseLandmarkerOptions(
                base_options=mp.tasks.BaseOptions(model_asset_buffer=model_path.read_bytes()),
                running_mode=mp.tasks.vision.RunningMode.VIDEO,
                min_pose_detection_confidence=0.6,
                min_pose_presence_confidence=0.6,
                min_tracking_confidence=0.6,
            )
        )

    def angle(self, rgb, now):
        image = self.mp.Image(image_format=self.mp.ImageFormat.SRGB, data=rgb)
        result = self.model.detect_for_video(image, int(now * 1000))
        points = result.pose_landmarks[0] if result.pose_landmarks else []
        world = result.pose_world_landmarks[0] if result.pose_world_landmarks else ()
        angle, self.spatial_angle = knee_angles(points, rgb.shape[1], rgb.shape[0], world)
        self.occluded = angle is None and leg_occluded(points)
        self.frontal = front_view(points, rgb.shape[1], rgb.shape[0])
        self.body = posture(points) if angle is not None or self.frontal else None
        return angle

    def close(self):
        self.model.close()
