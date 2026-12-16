"""No webcam, process enumeration, network or user data is needed for these tests."""
from contextlib import asynccontextmanager
from types import SimpleNamespace
import sys
import unittest
from unittest.mock import patch

from scripts.streamlabs_counter.detector import SquatSequence, knee_angle
from scripts.streamlabs_counter.sync import Sync
from scripts.streamlabs_counter.watcher import streamlabs_running, watch


class StreamlabsProcessTests(unittest.TestCase):
    def test_filters_process_name_and_windows_session(self):
        processes = []

        def session(pid, target):
            target._obj.value = 2 if pid == -1 else 1
            return True

        psutil = SimpleNamespace(process_iter=lambda _: processes)
        windows = SimpleNamespace(kernel32=SimpleNamespace(ProcessIdToSessionId=session))
        with patch.dict(sys.modules, {"psutil": psutil}), patch("ctypes.windll", windows, create=True):
            for pid, name, expected in [
                (1, "obs64.exe", False), (2, "chrome.exe", False),
                (-1, "Streamlabs Desktop.exe", False), (3, "STREAMLABS DESKTOP.EXE", True),
                (4, "Streamlabs OBS.exe", True), (5, None, False),
            ]:
                processes[:] = [SimpleNamespace(pid=pid, info={"name": name})]
                self.assertEqual(streamlabs_running(), expected)


class DetectorTests(unittest.TestCase):
    def test_visibility_and_angle(self):
        def p(x, y):
            return SimpleNamespace(x=x, y=y, visibility=0.9)

        pose = [p(0, 0) for _ in range(29)]
        pose[23], pose[25], pose[27] = p(.3, .4), p(.5, .4), p(.5, .85)
        pose[24].visibility = .2
        self.assertEqual(knee_angle(pose, 1920, 1080), 90)
        pose[23] = p(.5, .2)
        self.assertEqual(knee_angle(pose, 1920, 1080), 180)
        pose[11].visibility = .1
        self.assertIsNone(knee_angle(pose, 1920, 1080))

    def test_no_partial_reps_or_counting_while_still(self):
        for gap in (None, float("nan"), "timeout"):
            sequence = SquatSequence()
            count = 0
            now = 1
            for angle in (90, 170, 90, gap, 170, 170, 90, 170, 170):
                if angle == "timeout":
                    now += 1
                    continue
                for _ in range(6):
                    count += int(sequence.update(angle, now))
                    now += .1
            self.assertEqual(count, 1)


class WatcherTests(unittest.IsolatedAsyncioTestCase):
    async def test_preflight_fails_closed_and_grant_expires(self):
        reports = []
        client = Sync('test-token', reports.append)
        try:
            with patch('scripts.streamlabs_counter.sync.send', side_effect=[
                TimeoutError(), {'status':'Missing permission'}, {'status':'Off', 'allowed':False},
                {'status':'Ready', 'allowed':True}, TimeoutError(),
            ]) as send:
                for _ in range(3):
                    self.assertFalse(await client.permission())
                    self.assertFalse(client.allowed())
                self.assertTrue(await client.permission())
                self.assertTrue(client.allowed())
                client.valid_until = 0
                self.assertFalse(client.allowed())
                self.assertFalse(await client.permission())
                self.assertTrue(all(call.args == ('status','test-token',{}) for call in send.call_args_list))
        finally:
            client.event('stop')
            client.thread.join(timeout=2)

    async def simulate(self, timeline, paired=False):
        now = 0
        log = []
        reports = []
        index = 0

        def phase():
            return timeline[index][1] if index < len(timeline) else "end"

        async def sleep(delay):
            nonlocal now, index
            now += delay
            while index < len(timeline) and now >= timeline[index][0]:
                index += 1

        @asynccontextmanager
        async def open_reader(device_id):
            self.assertEqual(device_id, "selected")
            self.assertNotIn(phase(), ("off", "end"))
            log.append("open")
            if phase() == "busy":
                raise OSError("in use")
            try:
                yield lambda: phase() if isinstance(phase(), int) else None
            finally:
                log.append("close")

        class Pose:
            def angle(self, frame, timestamp):
                return frame

            def close(self):
                log.append("model closed")

        class Gate:
            def allowed(self):
                return phase() == 165

            async def permission(self):
                return self.allowed()

        await watch("selected", lambda: phase() == "end",
                    lambda text, reps: reports.append((text, reps)),
                    lambda: phase() not in ("off", "end"), open_reader, Pose,
                    clock=lambda: now, sleep=sleep, gate=Gate() if paired else None)
        return log, reports

    async def test_paired_waits_for_live_and_releases_on_permission_loss(self):
        log, reports = await self.simulate([(4, 'offline'), (6, 165), (10, 'paused')], paired=True)
        self.assertEqual(log, ['open', 'model closed', 'close'])
        self.assertIn('Camera off', reports[0][0])
        self.assertIn('Camera off', reports[-2][0])

    async def test_no_streamlabs_no_camera(self):
        log, reports = await self.simulate([(3, "off")])
        self.assertFalse(log)
        self.assertEqual(reports[-1][1], 0)

    async def test_restart_keeps_total_but_drops_partial_pose(self):
        log, reports = await self.simulate([
            (1, "off"), (1.5, 165), (2, 90), (2.5, 165), (3, 90), (5, "off"),
            (6, 165), (6.5, 90), (7, 165),
        ])
        self.assertEqual(log, ["open", "model closed", "close"] * 2)
        self.assertEqual(reports[-1][1], 2)

    async def test_busy_and_frozen_camera_recovery(self):
        log, reports = await self.simulate([
            (2, "busy"), (3.5, 165), (4, 90), (10, "stalled"),
            (12, 165), (12.5, 90), (13, 165),
        ])
        self.assertEqual(log.count("open"), 3)
        self.assertEqual(log.count("close"), 2)
        self.assertEqual(reports[-1][1], 1)

    async def test_no_default_camera(self):
        with self.assertRaises(ValueError):
            await watch("", None, None, None, None, None)
