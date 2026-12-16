"""Offline regression runner for local, labelled clips. Never opens a camera."""
import argparse
import json
from pathlib import Path
import time

import cv2
import psutil

from scripts.streamlabs_counter.detector import SquatSequence
from scripts.streamlabs_counter.pose import Pose

MODEL = Path(__file__).resolve().parents[2] / ".test-data/streamlabs/pose_landmarker_lite.task"


def samples(path):
    if not path.is_file() or path.suffix.lower() not in {".webm", ".mp4"}:
        raise ValueError("Expected a local video file")
    reader = cv2.VideoCapture(str(path.resolve()), cv2.CAP_FFMPEG)
    try:
        if not reader.isOpened():
            raise ValueError("Cannot open clip")
        count = 0
        start = None
        while True:
            ok, frame = reader.read()
            if not ok:
                break
            now = reader.get(cv2.CAP_PROP_POS_MSEC)
            if start is None:
                start = now
            while now - start > count * 80 + .001:
                yield previous
                count += 1
            previous = frame
        if count:
            yield previous
        else:
            raise ValueError("Clip has no timed frames")
    finally:
        reader.release()


def replay(pose, path, offset, case):
    sequence = SquatSequence()
    events = []
    for i, frame in enumerate(samples(path)):
        if i == 0:
            still = frame
        if case == "dim":
            frame = cv2.convertScaleAbs(frame, alpha=.45)
        elif case == "bright":
            frame = cv2.convertScaleAbs(frame, alpha=1.2, beta=24)
        elif case == "mirror":
            frame = cv2.flip(frame, 1)
        elif case == "low resolution":
            frame = cv2.resize(frame, (360, round(360 * frame.shape[0] / frame.shape[1])))
        elif case == "still":
            frame = still
        elif case == "no legs":
            frame = frame.copy()
            frame[frame.shape[0]//2:] = 0
        elif case == "dropouts" and i % 40 in (5, 6):
            continue
        now = (offset+i) * .08
        angle = pose.angle(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB), now)
        if sequence.update(angle, now, body=pose.body, occluded=pose.occluded):
            events.append(i)
    return i + 1, events


def run(path, reps, seconds):
    start = time.monotonic()
    process = psutil.Process()
    frames = passes = failures = 0
    cases = ["baseline", "mirror", "dim", "bright", "low resolution", "dropouts", "still", "no legs"]
    pose = Pose(MODEL) if seconds else None
    try:
        while True:
            case = "baseline" if seconds else cases[passes]
            model = pose or Pose(MODEL)
            try:
                size, events = replay(model, path, frames, case)
            finally:
                if not pose:
                    model.close()
            frames += size
            passes += 1
            expected = 0 if case in ("still", "no legs") else reps
            failures += int(len(events) != expected)
            elapsed = time.monotonic() - start
            row = dict(clip=path.stem, case=case, frames=frames, passes=passes,
                       elapsed=round(elapsed, 2), rss_mib=round(process.memory_info().rss/2**20, 2),
                       threads=process.num_threads(), expected=expected, detected=len(events),
                       event_frames=events, failures=failures)
            print(json.dumps(row), flush=True)
            if (seconds and elapsed >= seconds) or (not seconds and passes == len(cases)):
                return failures
    finally:
        if pose:
            pose.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("clip", type=Path)
    parser.add_argument("reps", type=int)
    parser.add_argument("--seconds", type=int, default=0, help="Loop one model for at least this many real seconds")
    args = parser.parse_args()
    raise SystemExit(int(bool(run(args.clip, args.reps, args.seconds))))
