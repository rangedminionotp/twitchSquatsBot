"""Windows companion checks with no webcam or live credentials."""
import asyncio
from queue import SimpleQueue
import sys
import unittest
from unittest.mock import AsyncMock, Mock, patch
from urllib.error import HTTPError

from scripts.streamlabs_counter import package, preflight, tray
from scripts.streamlabs_counter.detector import SquatSequence
from scripts.streamlabs_counter.rehearsal import dry_run


class MovementTests(unittest.TestCase):
    def test_spatial_bend_requires_hip_descent_and_full_return(self):
        up = (170, 170, (.15, .43, .66))
        bend = (168, 134, (.23, .51, .67))
        bottom = (166, 102, (.33, .61, .69))
        almost_up = (145, 142, (.17, .45, .66))
        for middle, finish, expected in [
            ([bend]*3 + [bottom]*5, [up]*5, 1),
            ([bend]*3 + [bottom]*5, [almost_up]*8, 0),
            ([bend]*3 + [bottom]*5, [(170, 110, up[2])]*6, 0),
            ([bend]*3 + [bottom]*5, [(170, 170, bottom[2])]*6, 0),
            ([bend]*3 + [bottom]*5, [(170, 170, None)] + [up]*5, 0),
            ([bend]*3 + [(75, 170, bottom[2])]*5, [up]*5, 0),
            ([bend]*3 + [(166, 95, up[2])]*5, [up]*5, 0),
            ([bend]*3 + [(166, 95, (.32, .61, .84))]*5, [up]*5, 0),
            ([bend]*3 + [(166, None, bottom[2])]*5, [up]*5, 0),
            ([bend]*41 + [bottom]*5, [up]*5, 0),
            ([bottom]*5, [up]*5, 0),
        ]:
            with self.subTest(middle=middle, finish=finish):
                seq = SquatSequence()
                samples = [up]*5 + middle + finish
                self.assertEqual(sum(seq.update(a, i*.08, spatial_angle=z, body=b, frontal=True)
                                     for i, (a, z, b) in enumerate(samples)), expected)

    def test_slow_descent_keeps_reference_and_low_fps_finish_requires_extension(self):
        for last_angle, expected in [(145, False), (170, True)]:
            seq = SquatSequence()
            for i in range(12):
                delta = max(0, i - 4) * .007
                self.assertFalse(seq.update(170, i*.16, body=(.15+delta, .43+delta, .66), spatial_angle=165))
            self.assertAlmostEqual(seq.standing[0], .43)
            self.assertFalse(seq.update(168, 1.92, body=(.23, .51, .67), spatial_angle=134))
            for i in range(13, 17):
                self.assertFalse(seq.update(166, i*.16, body=(.33, .61, .69), spatial_angle=102))
            self.assertEqual(seq.phase, "up")
            self.assertFalse(seq.update(145, 2.72, body=(.17, .45, .66), spatial_angle=142))
            self.assertEqual(seq.update(last_angle, 2.88, body=(.15, .43, .66), spatial_angle=170), expected)

    def test_frontal_squat_requires_descent_and_visible_return(self):
        stand = (170, (.15, .43, .66))
        bend = (144, (.23, .51, .67))
        bottom = (121, (.33, .61, .69))
        covered = (None, bottom[1])
        chair = (95, (.42, .65, .67))
        for samples, expected in [
            ([bend]*4 + [bottom]*5, 1),
            ([bend]*4 + [covered]*13, 1),
            ([bend]*4 + [covered]*15 + [(None, None)], 0),
            ([bend]*4 + [covered]*46, 0),
            ([bend]*4 + [bottom]*5 + [stand]*6 + [bend]*4 + [bottom]*4, 2),
            ([chair]*10, 0),
            ([bend]*10, 0),
            ([bend]*4 + [bottom]*2, 0),
            ([bend]*4 + [bottom]*72, 0),
            ([bend]*4 + [(None, None)]*2 + [bottom]*6, 0),
            ([bend]*4 + [(115, (.22, .61, .69))]*6, 0),
        ]:
            with self.subTest(samples=samples):
                seq = SquatSequence()
                reps = [i for i, (a, b) in enumerate([stand]*6 + samples + [stand]*8)
                        if seq.update(a, i*.08, body=b, frontal=b is not None,
                                      occluded=a is None and b is not None)]
                self.assertEqual(len(reps), expected)
                if expected:
                    self.assertGreaterEqual(reps[-1], 6 + len(samples) + 2)

    def test_finish_with_short_visible_window_no_bouncing_or_duplicate_frames(self):
        up = (170, (.20, .45, .70))
        low = (70, (.42, .68, .72))
        for finish, expected in [
            ([up]*2, 0), ([up]*3, 1), ([up]*2 + [(None, None)] + [up]*5, 0),
            ([up]*12 + [low, up]*10, 1), ([up]*5 + [low]*5 + [up]*5, 2),
            ([(155, (.3, .55, .70))]*6, 0),
        ]:
            with self.subTest(length=len(finish), expected=expected):
                seq = SquatSequence()
                self.assertEqual(sum(seq.update(angle, i*.08, body=body)
                                     for i, (angle, body) in enumerate([up]*6 + [low]*6 + finish)), expected)

    def test_only_a_complete_squat_counts(self):
        up = (170, (.20, .45, .70))
        squat = (70, (.42, .68, .72))
        for samples, expected in [
            ([squat]*6, 1),
            ([(95, (.42, .65, .67))]*6, 0),  # chair
            ([(75, (.44, .50, .70))]*6, 0),  # bending over
            ([(80, (.33, .55, .72))]*6, 0),  # shallow
            ([squat]*65, 0),  # prolonged sitting
            ([squat]*6 + [(None, None)], 0),
            ([squat]*6 + [(168, (.4, .64, .7))]*65, 0),
        ]:
            with self.subTest(sample=samples[0], length=len(samples)):
                seq = SquatSequence()
                total = sum(seq.update(angle, i / 10, body=body)
                            for i, (angle, body) in enumerate([up]*6 + samples + [up]*6))
                self.assertEqual(total, expected)


class RehearsalTests(unittest.IsolatedAsyncioTestCase):
    def test_duplicate_sequences_through_reconnect(self):
        from scripts.streamlabs_counter.sync import Sync
        reports = SimpleQueue()
        sent = []

        def send(path, _, payload):
            if path == 'sync' and payload['ticket']:
                sent.append(payload['ticket'])
            return dict(status='Ready', ticket=str(len(sent) + 1))

        client = Sync('offline', reports.put, transport=send)
        try:
            for event, seq, expected in [
                ('on', None, 'Ready'), ('rep', 1, 'Ready'), ('rep', 1, 'Duplicate rep ignored'),
                ('off', None, 'Camera off'), ('on', None, 'Ready'), ('rep', 1, 'Duplicate rep ignored'),
                ('rep', 2, 'Ready'), ('rep', 1, 'Duplicate rep ignored'),
            ]:
                client.event(event, seq)
                self.assertEqual(reports.get(timeout=2), expected)
            self.assertEqual(sent, ['1', '2'])
        finally:
            client.event('stop')
            client.thread.join(2)
        self.assertFalse(client.thread.is_alive())

    async def test_dry_run_is_isolated_and_cancellable(self):
        async def tick(_):
            await asyncio.sleep(.005)
        reports = []
        with patch('scripts.streamlabs_counter.sync.send', side_effect=AssertionError), \
                patch('scripts.streamlabs_counter.sync.credentials', side_effect=AssertionError), \
                patch('socket.create_connection', side_effect=AssertionError):
            def report(msg, n):
                reports.append((msg, n))
            result = await dry_run(lambda: any(n for _,n in reports), report, lambda _:None, tick)
            self.assertIsNone(result)
            self.assertIn("stopped", reports[-1][0])
            reports.clear()
            result = await dry_run(lambda:False, report, lambda _:None, tick)
            self.assertEqual(result.history, [2, 1])
            self.assertEqual(result.overlay, [9, 8, 7])
            self.assertTrue(any('interrupted' in s for s, _ in reports))
            self.assertTrue(any('Restarting' in s for s, _ in reports))
            self.assertEqual(reports[-1][1], 3)
            self.assertEqual(reports[-1][0], "Dry Run passed · 3 reps in 2 sets · Overlay 10 → 7")


@unittest.skipUnless(sys.platform == "win32", "Windows counter UI")
class CounterLayoutTests(unittest.TestCase):
    def test_local_actions_and_result_keep_the_same_position(self):
        import tkinter as tk
        from scripts.streamlabs_counter import app
        try:
            from scripts.streamlabs_counter.view import CounterView
        except ModuleNotFoundError as exc:
            if exc.name != "PIL":
                raise
            self.skipTest("Install the counter dependencies")
        root = tk.Tk()
        self.addCleanup(root.destroy)
        root.withdraw()
        action = Mock()
        frames = app.cat_frames(root)
        export = Mock()
        view = CounterView(root, frames, tk.BooleanVar(value=False),
                           change_mode=Mock(), refresh=Mock(), toggle=action,
                           pair=Mock(), login=Mock(), check=Mock(), update=Mock(), export=export)
        view.export.invoke()
        export.assert_called_once_with()
        view.set_mode(True, True)
        view.set_status("Camera off · Ready")
        view.set_action("Start camera test", True)
        root.update_idletasks()
        height = root.winfo_reqheight()
        view.rehearse.invoke()
        action.assert_called_once_with(simulate=True, rehearsal=True)
        view.set_action("Stop test", True, running=True)
        view.set_status("Restarting Streamlabs · Discarding partial rep")
        view.set_detail("Test overlay · 9 owed · Set 1 · 1/2")
        root.update_idletasks()
        self.assertEqual(root.winfo_reqheight(), height)
        view.set_detail("")
        view.set_status("✓  Dry Run passed · 3 reps in 2 sets · Overlay 10 → 7")
        root.update_idletasks()
        self.assertEqual(root.winfo_reqheight(), height)
        view.set_mode(False, False)
        self.assertFalse(view.simulations.grid_info())
        self.assertTrue(view.auto.grid_info())
        action.assert_called_once()


class DiagnosticsTests(unittest.TestCase):
    def test_report_only_contains_local_allowlisted_fields(self):
        import json
        from pathlib import Path
        from tempfile import TemporaryDirectory
        from scripts.streamlabs_counter.diagnostics import Diagnostics

        log = Diagnostics()
        secret = '@private-name · token=secret C:/user/private-camera'
        log.checked([('Camera', secret, True), ('Live sync', secret, False), (secret, secret, True)])
        log.observe('sync', '@private-name · Duplicate rep ignored')
        log.observe('sync', secret)
        log.observe('progress', (secret, 123456789))
        log.observe('progress', ('Camera unavailable or busy · Retrying', 123456789))
        log.dry_run = 'running'
        log.observe('error', secret)
        log.observe('idle', None)
        options = dict(paired=True, selected=True, test_mode=True, running=False)
        with TemporaryDirectory() as folder, patch('scripts.streamlabs_counter.sync.send',
                                                    side_effect=AssertionError('No network')):
            path = log.export(Path(folder), **options)
            raw = path.read_text(encoding='utf-8')
            for text in ('private', 'secret', 'token', '123456789', 'C:/'):
                self.assertNotIn(text, raw)
            result = json.loads(raw)
            self.assertEqual(result['dry_run'], 'failed')
            self.assertEqual(result['signals'], dict(camera_retry=1, duplicate_ignored=1, worker_failed=1))
            self.assertEqual(result['last_preflight'], dict(camera=True, live_sync=False))
            log.dry_run = 'running'
            log.observe('passed', None)
            log.observe('idle', None)
            self.assertEqual(log.dry_run, 'passed')
            with self.assertRaises(OSError):
                log.export(path, **options)
            self.assertEqual(path.read_text(encoding='utf-8'), raw)


class PreflightTests(unittest.TestCase):
    def inspect(self, *, found=True, result=None, paired=True, running=True):
        camera, model, path = Mock(), Mock(), Mock()
        camera.cameras = AsyncMock(return_value=[("a" if found else "b", "Webcam")])
        model.read_bytes.return_value = b"model"
        path.is_file.return_value = paired
        with patch.object(preflight, "credentials", return_value={"token": "fixture"}) as read, \
                patch.object(preflight, "streamlabs_running", return_value=running), \
                patch.object(preflight, "send", side_effect=[result]) as send, \
                patch.object(preflight, "sha256") as digest:
            digest.return_value.hexdigest.return_value = preflight.MODEL_SHA256
            rows = asyncio.run(preflight.inspect(camera, ("a", "Webcam"), model, path))
            if paired:
                send.assert_called_once_with("status", "fixture", {})
            else:
                read.assert_not_called()
                send.assert_not_called()
            camera.shared_reader.assert_not_called()
            return {name: (value, passed) for name, value, passed in rows}

    def test_unpaired_and_missing_saved_device(self):
        rows = self.inspect(found=False, paired=False, running=False)
        self.assertFalse(rows["Camera"][1])
        self.assertFalse(rows["Streamlabs"][1])
        self.assertFalse(rows["Pairing"][1])

    def test_sync_off_and_old_server(self):
        rows = self.inspect(result={"status": "Sync off", "allowed": False})
        self.assertTrue(rows["Camera"][1])
        self.assertFalse(rows["Live sync"][1])
        self.assertFalse(rows["Twitch"][1])
        self.assertFalse(rows["Daily limit"][1])

    def test_valid_status_does_not_start_counting(self):
        result = dict(allowed=True, status="Ready to open camera", daily_limit="ready",
                      sync_enabled=True, twitch="live")
        self.assertTrue(all(ok for _, ok in self.inspect(result=result).values()))
        result.update(allowed=False, status="Another camera is counting")
        self.assertFalse(self.inspect(result=result)["Counter"][1])

    def test_invalid_pairing_and_timeout(self):
        rows = self.inspect(result=HTTPError("", 401, "", None, None))
        self.assertFalse(rows["Pairing"][1])
        for result in (TimeoutError(), None, {}):
            self.assertFalse(self.inspect(result=result)["Connection"][1])


class PackageTests(unittest.TestCase):
    def test_no_update_executable_in_source_mode(self):
        with patch.object(package, "command") as call:
            self.assertIn("Manual installation", package.update_message())
            call.assert_not_called()

    def test_update_status(self):
        with patch.object(package, "packaged", return_value=True), \
                patch.object(package, "command", side_effect=["Available", "NoUpdates", "Unavailable"]) as call:
            self.assertIn("available", package.update_message())
            self.assertIn("Up to date", package.update_message())
            self.assertIn("Could not", package.update_message())
            call.assert_called_with("update")

    @unittest.skipUnless(sys.platform == "win32", "Windows startup")
    def test_msix_only_uses_windows_startup_task(self):
        from scripts.streamlabs_counter import app
        with patch.object(package, "packaged", return_value=True), patch.object(app, "winreg") as registry, \
                patch.object(package, "command", side_effect=["Disabled","Enabled","Disabled","DisabledByUser"]):
            self.assertFalse(app.starts_at_login())
            app.set_login(True)
            app.set_login(False)
            with self.assertRaises(OSError):
                app.set_login(True)
            registry.CreateKeyEx.assert_not_called()

    def test_tray_stopped_and_running(self):
        icon = tray.Tray(SimpleQueue(), None)
        icon.icon = Mock()
        icon.ready = True
        icon.update("Test", True)
        self.assertTrue(icon.stoppable)
        self.assertIn("Test", icon.icon.title)
        icon.update("Camera off", False)
        self.assertFalse(icon.stoppable)
        icon.close()
        icon.icon.stop.assert_called_once()
