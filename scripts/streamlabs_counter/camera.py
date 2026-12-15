"""Read a selected Windows camera without changing its format or requesting audio."""

from contextlib import asynccontextmanager
from pathlib import Path
from threading import Event

from winrt.windows.graphics.imaging import BitmapPixelFormat, SoftwareBitmap
from winrt.windows.media.capture import (
    MediaCapture, MediaCaptureInitializationSettings, MediaCaptureMemoryPreference,
    MediaCaptureSharingMode, MediaStreamType, StreamingCaptureMode,
)
from winrt.windows.media.capture.frames import (
    MediaFrameReaderAcquisitionMode, MediaFrameReaderStartStatus,
    MediaFrameSourceGroup, MediaFrameSourceKind,
)
from winrt.windows.media.mediaproperties import MediaEncodingSubtypes
from winrt.windows.storage.streams import Buffer

from .detector import knee_angle


def color_sources(group):
    priority = (MediaStreamType.VIDEO_PREVIEW, MediaStreamType.VIDEO_RECORD)
    return sorted((s for s in group.source_infos
                   if s.source_kind == MediaFrameSourceKind.COLOR and s.media_stream_type in priority),
                  key=lambda s: priority.index(s.media_stream_type))


async def cameras():
    groups = await MediaFrameSourceGroup.find_all_async()
    return [(g.id, g.display_name) for g in groups if color_sources(g)]


def settings():
    config = MediaCaptureInitializationSettings()
    config.streaming_capture_mode = StreamingCaptureMode.VIDEO
    config.memory_preference = MediaCaptureMemoryPreference.CPU
    config.sharing_mode = MediaCaptureSharingMode.SHARED_READ_ONLY
    return config


def rgb_pixels(bitmap):
    import numpy as np
    if bitmap.bitmap_pixel_format != BitmapPixelFormat.BGRA8:
        with SoftwareBitmap.convert(bitmap, BitmapPixelFormat.BGRA8) as bgra:
            return rgb_pixels(bgra)
    w, h = bitmap.pixel_width, bitmap.pixel_height
    buffer = Buffer(w * h * 4)
    bitmap.copy_to_buffer(buffer)
    pixels = np.frombuffer(buffer, dtype=np.uint8).reshape(h, w, 4)
    return np.ascontiguousarray(pixels[:, :, 2::-1])


@asynccontextmanager
async def shared_reader(device_id):
    group = await MediaFrameSourceGroup.from_id_async(device_id)
    if group is None or group.id != device_id:
        raise OSError("Selected camera is disconnected")
    config = settings()
    config.source_group = group
    with MediaCapture() as capture:
        await capture.initialize_with_settings_async(config)
        for info in color_sources(group):
            try:
                source = capture.frame_sources[info.id]
            except KeyError:
                continue
            for subtype in (MediaEncodingSubtypes.bgra8, None):
                try:
                    if subtype:
                        reader = await capture.create_frame_reader_with_subtype_async(source, subtype)
                    else:
                        reader = await capture.create_frame_reader_async(source)
                except OSError:
                    if not subtype:
                        raise
                    continue
                with reader:
                    reader.acquisition_mode = MediaFrameReaderAcquisitionMode.REALTIME
                    arrived = Event()
                    token = reader.add_frame_arrived(lambda *_: arrived.set())
                    try:
                        if await reader.start_async() != MediaFrameReaderStartStatus.SUCCESS:
                            continue
                        try:
                            yield lambda: latest_rgb(reader, arrived)
                        finally:
                            await reader.stop_async()
                        return
                    finally:
                        reader.remove_frame_arrived(token)
        raise OSError("No shared color stream available")


def latest_rgb(reader, arrived):
    if not arrived.is_set():
        return None
    arrived.clear()
    frame = reader.try_acquire_latest_frame()
    if frame is None:
        return None
    with frame:
        video = frame.video_media_frame
        bitmap = video.software_bitmap if video else None
        if bitmap is not None:
            with bitmap:
                return rgb_pixels(bitmap)
    return None


class Pose:
    def __init__(self, model_path: Path):
        import mediapipe as mp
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
        return knee_angle(points, rgb.shape[1], rgb.shape[0])

    def close(self):
        self.model.close()


async def self_test(model_path):
    """Exercise the packaged Windows bindings and actual model without device access."""
    import numpy as np
    config = settings()
    assert config.sharing_mode == MediaCaptureSharingMode.SHARED_READ_ONLY
    assert config.streaming_capture_mode == StreamingCaptureMode.VIDEO
    with SoftwareBitmap(BitmapPixelFormat.BGRA8, 320, 240) as bitmap:
        pixels = Buffer(320 * 240 * 4)
        pixels.length = pixels.capacity
        np.frombuffer(pixels, dtype=np.uint8).reshape(-1, 4)[:] = [10, 20, 30, 255]
        bitmap.copy_from_buffer(pixels)
        rgb = rgb_pixels(bitmap)
        assert rgb.shape == (240, 320, 3) and list(rgb[0, 0]) == [30, 20, 10]
    pose = Pose(model_path)
    try:
        assert pose.angle(rgb, 1.0) is None
    finally:
        pose.close()
    # Verify the WinRT coroutine bridge without enumerating any hardware.
    from winrt.windows.storage.streams import InMemoryRandomAccessStream
    with InMemoryRandomAccessStream() as stream:
        assert await stream.write_async(pixels) == pixels.length
