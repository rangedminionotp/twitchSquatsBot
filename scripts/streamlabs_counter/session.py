"""Choose the sink once, before opening a reader. Tests never construct a sync client."""
import asyncio

from .detector import SquatSequence
from .sync import Sync, credentials
from .watcher import streamlabs_running, watch


async def monitor(*, live, credential_path, camera, device, model, stopped, report, status):
    def pose():
        return camera.Pose(model)

    async def sleep(seconds):
        # React to Stop even during offline polling and camera retries.
        while seconds > 0 and not stopped():
            await asyncio.sleep(min(seconds, 0.1))
            seconds -= 0.1

    if not live:
        await watch(device, stopped, report, lambda: True, camera.shared_reader, pose, sleep=sleep)
        return

    account = credentials(credential_path)
    sync = Sync(account["token"], lambda msg: status(f"@{account['login']} · {msg}"))
    try:
        await watch(device, stopped, report, streamlabs_running, camera.shared_reader,
                    pose, sleep=sleep, gate=sync, emit=sync.event,
                    emit_rep=lambda number: sync.event("rep", number))
    finally:
        sync.event("stop")
        await asyncio.to_thread(sync.thread.join, 8)


async def demo(stopped, report, sleep=asyncio.sleep):
    """Run two complete cycles through the real detector, without devices or network."""
    sequence = SquatSequence()
    count = 0
    tick = 0
    for angle in (170, 95, 170, 95, 170):
        for _ in range(6):
            if stopped():
                return
            count += int(sequence.update(angle, tick / 10))
            report("Demo · Standing" if angle == 170 else "Demo · Squatting", count)
            tick += 1
            await sleep(0.1)
    report("Demo complete · Camera stayed off", count)
