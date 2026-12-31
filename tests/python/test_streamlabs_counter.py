"""No webcam, process enumeration, network or user data is needed for these tests."""
from contextlib import asynccontextmanager
from types import SimpleNamespace
import sys
import unittest
from unittest.mock import patch

from scripts.streamlabs_counter.detector import SquatSequence, knee_angle, knee_angles, leg_occluded
from scripts.streamlabs_counter.sync import Sync
from scripts.streamlabs_counter.watcher import streamlabs_running, watch
from scripts.streamlabs_counter import session


class TestModeTests(unittest.IsolatedAsyncioTestCase):
    async def test_paired_test_uses_no_credentials_network_or_streamlabs(self):
        reports = []
        angles = [angle for angle in (170, 95, 170, 95, 170) for _ in range(6)]

        @asynccontextmanager
        async def reader(device):
            self.assertEqual(device, "offline-test")
            yield lambda: angles.pop(0)

        camera = SimpleNamespace(shared_reader=reader, Pose=lambda _: SimpleNamespace(
            angle=lambda value, now: value, close=lambda: None))
        with patch.object(session, "credentials", side_effect=AssertionError), \
                patch.object(session, "Sync", side_effect=AssertionError), \
                patch.object(session, "streamlabs_running", side_effect=AssertionError):
            await session.monitor(live=False, credential_path="paired", camera=camera, device="offline-test",
                                  model=None, stopped=lambda: not angles,
                                  report=lambda message, count: reports.append(count), status=self.fail)
        self.assertEqual(sorted(set(reports)), [0, 1, 2])

    async def test_demo_is_local_cancelable_and_starts_fresh(self):
        async def fast(_):
            pass
        reports = []
        def report(_, count):
            reports.append(count)
        with patch.object(session, "watch", side_effect=AssertionError):
            await session.demo(lambda: 1 in reports, report, fast)
            self.assertEqual(reports[-1], 1)
            reports.clear()
            await session.demo(lambda: False, report, fast)
            self.assertEqual((reports[0], reports[-1]), (0, 2))

    async def test_missing_pairing_never_falls_back_to_camera(self):
        with patch.object(session, "credentials", side_effect=FileNotFoundError), \
                patch.object(session, "watch", side_effect=AssertionError):
            with self.assertRaises(FileNotFoundError):
                await session.monitor(live=True, credential_path="gone", camera=None, device="unused",
                                      model=None, stopped=lambda: False, report=self.fail, status=self.fail)

    async def test_paired_standby_with_sync_off_does_not_open_camera(self):
        from unittest.mock import Mock
        camera = Mock()
        reports = []
        with patch.object(session, "credentials", return_value={"login":"test", "token":"fixture"}), \
                patch.object(session, "streamlabs_running", return_value=True), \
                patch("scripts.streamlabs_counter.sync.send",
                      return_value={"allowed":False, "status":"Sync off"}) as send:
            await session.monitor(live=True, credential_path="paired", camera=camera, device="fixture",
                                  model=None, stopped=lambda: bool(reports),
                                  report=lambda text, count: reports.append((text, count)), status=lambda _:None)
            send.assert_called_once_with("status", "fixture", {})
            camera.shared_reader.assert_not_called()
            camera.Pose.assert_not_called()
            self.assertEqual(reports[-1][1], 0)


@unittest.skipUnless(sys.platform == "win32", "Windows startup settings")
class StartupTests(unittest.TestCase):
    def test_login_requires_pairing_opt_in_and_saved_camera(self):
        from scripts.streamlabs_counter import app
        with patch.object(app, "DEVICE") as device, patch.object(app, "starts_at_login") as opted, \
                patch.object(app, "saved_camera") as selected:
            for paired, startup, camera in [(False, True, True), (True, False, True),
                                            (True, True, False), (True, True, True)]:
                device.is_file.return_value = paired
                opted.return_value = startup
                selected.return_value = camera
                self.assertEqual(app.can_auto_start(), paired and startup and camera)

    def test_registration_points_only_to_the_live_entrypoint(self):
        from scripts.streamlabs_counter import app
        with patch.object(app, "winreg") as registry:
            app.set_login(True)
            self.assertTrue(registry.SetValueEx.call_args.args[-1].endswith(" --login"))
            registry.QueryValueEx.return_value = ("some other version", 1)
            app.set_login(False)
            registry.DeleteValue.assert_not_called()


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
    def test_depth_angle_uses_the_same_visible_leg_as_image_angle(self):
        points = [SimpleNamespace(x=.5, y=.5, visibility=.9) for _ in range(29)]
        world = [SimpleNamespace(x=0, y=0, z=0) for _ in points]
        points[23].y, points[27].y = .35, .75
        points[24].visibility = .65
        world[23].z, world[27].y = 1, 1
        self.assertEqual(knee_angles(points, 720, 480, world), (180, 90))
        self.assertEqual(knee_angles(points, 720, 480), (180, None))
        world[23].z = float("nan")
        self.assertEqual(knee_angles(points, 720, 480, world), (180, None))
        points[27].visibility = points[28].visibility = .1
        self.assertEqual(knee_angles(points, 720, 480, world), (None, None))

    def test_partial_leg_loss_requires_visible_torso_and_knee(self):
        points = [SimpleNamespace(x=.5, y=.5, visibility=.9) for _ in range(29)]
        self.assertFalse(leg_occluded([]))
        self.assertFalse(leg_occluded(points))
        points[25].visibility = .55
        points[28].y = 1.01
        self.assertTrue(leg_occluded(points))
        self.assertIsNone(knee_angle(points, 1280, 720))
        for i in (11, 12, 23, 24, 26):
            with self.subTest(hidden=i):
                points[i].visibility = .1
                self.assertFalse(leg_occluded(points))
                points[i].visibility = .9

    def replay(self, samples):
        sequence = SquatSequence()
        return [i for i, a in enumerate(samples)
                if sequence.update(None if a == "leg" else a, i * .08, occluded=a == "leg")]

    def test_occluded_at_bottom_recovers_once_after_visible_standing(self):
        # Eight missing samples span 720 ms between valid angles.
        samples = [170]*5 + [95]*5 + ["leg"]*8 + [104, 140] + [170]*12
        self.assertEqual(self.replay(samples), [23])

    def test_occlusion_never_contributes_to_a_hold(self):
        self.assertFalse(self.replay([170]*5 + [95]*2 + ["leg"]*4 + [95] + [170]*8))
        samples = [170]*5 + [95]*5 + [170]*2 + ["leg"]*3 + [170]*6
        self.assertEqual(self.replay(samples), [17])

    def test_unconfirmed_or_lost_motion_does_not_finish_a_rep(self):
        for partial in ([140]*6, ["leg"]*6, [95]*5 + ["leg"]*11,
                        [95]*5 + ["leg", None], [95]*5 + [float("nan")]):
            with self.subTest(partial=partial):
                self.assertFalse(self.replay([170]*5 + partial + [170]*8))

    def test_stalled_camera_is_not_leg_occlusion(self):
        sequence = SquatSequence()
        for i, angle in enumerate([170]*5 + [95]*5):
            sequence.update(angle, i * .08)
        # No frames at all for 720 ms must still reset the sequence.
        for i in range(8):
            self.assertFalse(sequence.update(170, 1.44 + i * .08))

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
                yield lambda: phase() if isinstance(phase(), (int, tuple)) or phase() in ("leg", "gone") else None
            finally:
                log.append("close")

        class Pose:
            def angle(self, frame, timestamp):
                if isinstance(frame, tuple):
                    angle, self.spatial_angle, self.body = frame
                    return angle
                self.occluded = frame == "leg"
                return frame if isinstance(frame, int) else None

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

    async def test_nearly_straight_projection_still_reaches_rise_and_counts_once(self):
        stand = (170, 170, (.15, .43, .66))
        bend = (168, 134, (.23, .51, .67))
        bottom = (166, 102, (.33, .61, .69))
        _, reports = await self.simulate([(.5, stand), (.8, bend), (1.3, bottom), (2, stand)])
        self.assertIn(("Ready · Squat down", 0), reports)
        self.assertIn(("Rise to finish the rep", 0), reports)
        self.assertIn(("Ready · Squat down", 1), reports)
        self.assertEqual(reports[-1][1], 1)

    async def test_leg_occlusion_pauses_but_leaving_the_frame_resets(self):
        for loss, expected in [("leg", 1), ("gone", 0)]:
            with self.subTest(loss=loss):
                _, reports = await self.simulate([
                    (.5, 165), (1, 90), (1.55, loss), (2.2, 165),
                ])
                self.assertEqual(reports[-1][1], expected)
                if loss == "leg":
                    self.assertIn(("Keep one full leg in view", 0), reports)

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
