"""A disposable broadcast. The controller supplies neither a device nor an account."""
import asyncio
from contextlib import asynccontextmanager

from .sync import Sync
from .watcher import watch


class Sandbox:
    """In-memory Twitch, one-use ticket endpoint and overlay for a single run."""
    def __init__(self):
        self.live = False
        self.dropped = False
        self.retried = False
        self.last = None
        self.ticket = None
        self.serial = 0
        self.history = []
        self.overlay = []

    def request(self, path, _, data):
        if path == "status":
            return {"allowed": self.live, "status": "Ready" if self.live else "Stream offline"}
        if path == "off":
            self.ticket = None
            return {}
        if path != "sync" or not self.live:
            raise ValueError("Unexpected request")
        ticket = data["ticket"]
        if ticket and ticket == self.last:
            self.retried = True
        else:
            if ticket:
                if ticket != self.ticket:
                    raise ValueError("Expired ticket")
                self.last = ticket
                if not self.history or self.history[-1] == 2:
                    self.history.append(0)
                self.history[-1] += 1
                self.overlay.append(10 - sum(self.history))
            self.serial += 1
            self.ticket = str(self.serial)
            if ticket and not self.dropped:
                self.dropped = True
                raise TimeoutError("Lost acknowledgement")
        return {"ticket": self.ticket, "status": "Connected"}


class SimulatedPose:
    def angle(self, sample, now):
        self.body = (.20, .45, .70) if sample == 170 else (.42, .68, .72)
        return sample

    def close(self):
        pass


async def dry_run(stopped, report, detail, sleep=asyncio.sleep):
    """Feed synthetic postures through the real watcher, detector and sync worker."""
    sandbox = Sandbox()
    clock = 0.0
    running = False
    opened = closed = reps = 0
    outage = False
    restarted = False
    last_step = None
    finished = False

    def step(text):
        nonlocal last_step
        if text != last_step:
            report(text, reps)
            last_step = text

    def transport(path, key, data):
        if outage and path != "off":
            raise TimeoutError("Simulated outage")
        return sandbox.request(path, key, data)

    client = Sync("offline", lambda _: None, transport=transport)

    @asynccontextmanager
    async def reader(_):
        nonlocal opened, closed, running, outage, finished
        opened += 1
        attempt = opened
        samples = iter([170]*6 + [70]*6 + [170]*6 + [70]*6)

        def read():
            nonlocal running, outage, finished
            if not client.connected:
                return 170
            sample = next(samples, None)
            if sample is not None:
                return sample
            if attempt == 1:
                outage = True
                client.event("heartbeat")
            elif attempt == 2:
                running = False
            else:
                sandbox.live = False
                finished = True
            return 170
        try:
            yield read
        finally:
            closed += 1

    async def advance(delay):
        nonlocal clock, running, outage, restarted
        clock += delay
        if clock > 45:
            raise RuntimeError("Dry Run timed out")
        if not running:
            if opened:
                step("Restarting Streamlabs · Discarding partial rep")
                restarted = True
            else:
                step("Starting Streamlabs")
            if closed == opened:
                running = True
        elif not sandbox.live and not finished:
            step("Twitch online · Starting test stream")
            sandbox.live = True
        elif outage:
            step("Network interrupted · Reconnecting")
            if closed == opened and delay >= 1:
                outage = False
        elif not finished:
            step("Simulated stream · Set " + str(min(2, 1 + reps // 2)))
        if sandbox.overlay and sandbox.history:
            owed = sandbox.overlay[-1]
            done = 10 - owed
            detail(f"Test overlay · {owed} owed · Set {1 + done // 2} · {done % 2}/2")
        await sleep(.35 if delay >= 1 else .055)

    def progress(_, total):
        nonlocal reps
        if total != reps:
            reps = total
            step(f"Test rep {total} · " + ("Next set" if total == 2 else "Counted"))

    detail("Test overlay · 10 owed · No camera or network")
    try:
        await watch("offline", lambda: stopped() or finished, progress, lambda: running,
                    reader, SimulatedPose, clock=lambda: clock, sleep=advance,
                    gate=client, emit=client.event, emit_rep=lambda n: client.event("rep", n))
    finally:
        client.event("stop")
        await asyncio.to_thread(client.thread.join, 2)
    if stopped():
        step("Dry Run stopped · Test data discarded")
        return
    if (client.thread.is_alive() or not restarted or not sandbox.retried or opened != closed
            or opened != 3 or reps != 3 or sandbox.history != [2, 1] or sandbox.overlay != [9, 8, 7]):
        raise RuntimeError("Dry Run failed · Check recovery and test totals")
    step(f"Dry Run passed · {reps} reps in {len(sandbox.history)} sets · Overlay 10 → {sandbox.overlay[-1]}")
    return sandbox
