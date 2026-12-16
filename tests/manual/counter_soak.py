"""Accelerated offline soak. No camera, process discovery, accounts or HTTP."""
import argparse
import asyncio
from contextlib import asynccontextmanager
import json
import time

import psutil

from scripts.streamlabs_counter.rehearsal import SimulatedPose
from scripts.streamlabs_counter.watcher import watch


async def soak(minutes):
    start = time.monotonic()
    process = psutil.Process()
    tick = frames = reps = opened = closed = released = retries = denied = restarts = 0
    memory = []
    threads = []

    def sample():
        memory.append(process.memory_info().rss / 1048576)
        threads.append(process.num_threads())

    class Gate:
        connected = True

        def allowed(self):
            return not 34000 <= tick % 60000 < 38000

        async def permission(self):
            nonlocal denied
            denied += int(not self.allowed())
            return self.allowed()

    class Pose(SimulatedPose):
        def close(self):
            nonlocal released
            released += 1

    def read():
        nonlocal frames
        t = tick % 60000
        if 46000 <= t < 52000:
            return None
        frames += 1
        # Ten full cycles. Then interrupt three incomplete reps at the bottom.
        if (t < 20000 and 600 <= t % 2000 < 1300 or
                24000 <= t < 25000 or 33000 <= t < 34000 or 45000 <= t < 46000):
            return 70
        return 170

    @asynccontextmanager
    async def reader(_):
        nonlocal opened, closed
        opened += 1
        try:
            yield read
        finally:
            closed += 1

    def record(n):
        nonlocal reps
        if n != reps + 1 or tick % 60000 >= 20000 or tick // 2000 % 30 != reps % 10:
            raise AssertionError((tick, n, reps))
        reps = n

    def report(message, _):
        nonlocal retries, restarts
        retries += int('Retrying' in message)
        restarts += int(message.startswith('Waiting for Streamlabs'))

    async def advance(delay):
        nonlocal tick
        previous = tick // 60000
        tick += round(delay * 1000)
        if tick // 60000 != previous:
            if reps != (previous + 1) * 10:
                raise AssertionError((tick, reps))
            sample()

    sample()
    await watch('synthetic', lambda: tick >= 60000 * minutes, report,
                lambda: not 25000 <= tick % 60000 < 28000, reader, Pose,
                clock=lambda: tick / 1000, sleep=advance, gate=Gate(), emit_rep=record)
    sample()
    if not (opened == closed == released == 1 + 3 * minutes and retries == denied == minutes
            and restarts >= minutes and reps == minutes * 10):
        raise AssertionError((opened, closed, released, retries, denied, restarts, reps))
    if max(memory) - memory[0] > 16 or threads[-1] > threads[0]:
        raise AssertionError('Unexpected resource growth')
    return dict(minutes=minutes, elapsed=round(time.monotonic()-start, 2), frames=frames,
                expected=10*minutes, detected=reps, interruptions=minutes*3, opened=opened,
                closed=closed, poses_released=released, threads_peak=max(threads),
                rss_mib=[round(v, 2) for v in (memory[0], max(memory), memory[-1])])


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--minutes', default=480, type=int)
    args = parser.parse_args()
    if args.minutes < 1:
        parser.error('Use at least one minute')
    print(json.dumps(asyncio.run(soak(args.minutes))))
