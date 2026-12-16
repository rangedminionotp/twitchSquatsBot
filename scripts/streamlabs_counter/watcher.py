"""Watch Streamlabs across scene changes. Send finished reps only to an opted-in sink."""
import asyncio
from time import monotonic

from .detector import SquatSequence

STREAMLABS = {"streamlabs desktop.exe", "streamlabs obs.exe"}


def streamlabs_running():
    import ctypes
    import os
    import psutil

    def session(pid):
        value = ctypes.c_ulong()
        if ctypes.windll.kernel32.ProcessIdToSessionId(pid, ctypes.byref(value)):
            return value.value

    current = session(os.getpid())
    return current is not None and any(
        (proc.info["name"] or "").casefold() in STREAMLABS and session(proc.pid) == current
        for proc in psutil.process_iter(["name"])
    )


async def watch(device_id, stopped, report, running, open_reader, make_pose,
                clock=monotonic, sleep=asyncio.sleep, emit=lambda event: None, gate=None, emit_rep=None):
    if not device_id:
        raise ValueError("Select a camera first")
    reps = 0
    while not stopped():
        if not running():
            report("Waiting for Streamlabs Desktop", reps)
            await sleep(1)
            continue

        if gate:
            if not await gate.permission():
                report("Camera off · Waiting for live sync", reps)
                await sleep(4)
                continue
            if stopped() or not running():
                continue
        report("Opening selected camera…", reps)
        try:
            async with open_reader(device_id) as read:
                if stopped() or not running() or (gate and not gate.allowed()):
                    continue
                sequence = SquatSequence()
                pose = make_pose()
                ready = False
                try:
                    last_frame = clock()
                    check = last_frame
                    while not stopped() and (not gate or gate.allowed()):
                        now = clock()
                        if now >= check:
                            if not running():
                                break
                            check = now + 0.5
                        frame = read()
                        if frame is None:
                            if ready and now - last_frame > sequence.FRAME_TIMEOUT:
                                emit('off')
                                ready = False
                            if now - last_frame > 4:
                                raise TimeoutError("Camera stopped delivering frames")
                            await sleep(0.04)
                            continue
                        last_frame = now
                        if not ready:
                            emit('on')
                            ready = True
                        if gate and not getattr(gate, "connected", True):
                            sequence.reset()
                            report("Waiting for live sync", reps)
                            await sleep(.08)
                            continue
                        angle = pose.angle(frame, now)
                        if stopped() or (gate and not gate.allowed()):
                            break
                        if sequence.update(angle, now, occluded=getattr(pose, "occluded", False),
                                           body=getattr(pose, "body", None)):
                            if gate and (not running() or not getattr(gate, "connected", True)):
                                break
                            reps += 1
                            if emit_rep is None:
                                emit('rep')
                            else:
                                emit_rep(reps)
                        hint = {"stand": "Stand tall", "down": "Ready · Squat down",
                                "up": "Rise to finish the rep"}[sequence.phase]
                        if angle is None:
                            hint = ("Keep one full leg in view" if sequence.last_valid is not None
                                    else "Show both shoulders and one full leg")
                        report(hint, reps)
                        await sleep(max(0.01, 0.08 - (clock() - now)))
                finally:
                    emit('off')
                    pose.close()
        except OSError as error:
            if stopped():
                break
            if isinstance(error, PermissionError) or getattr(error, "winerror", None) in (-2147024891, 5):
                report("Allow desktop camera access in Windows Settings", reps)
            else:
                report("Camera unavailable or busy · Retrying", reps)
            await sleep(3)
    report("Stopped · Camera released", reps)
