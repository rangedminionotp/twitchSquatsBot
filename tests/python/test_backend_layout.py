"""Exercise backend seams without starting any worker or connecting to a channel."""
from datetime import datetime, timezone
from io import BytesIO
import json
import unittest
from unittest.mock import Mock
from zipfile import ZipFile

from squat_capture.cloud.live.capture.counter_download import counter_archive
from squat_capture.local.camera.commands import camera_progress, queue_action
from squat_capture.local.twitch import webhook
from squat_capture.local.web.responses import PageHandler


class BackendLayoutTests(unittest.TestCase):
    def test_maintenance_commands_delegate_to_feature_modules(self):
        from squat_capture.cloud import activity_recovery, backup, backup_job
        from squat_capture.cloud.storage import backup as snapshots, backup_job as scheduled
        from squat_capture.cloud.reports.activity import activity_recovery as recovery

        self.assertIs(backup.backup, snapshots.backup)
        self.assertIs(backup_job.run_backup, scheduled.run_backup)
        self.assertIs(activity_recovery.recover, recovery.recover)

    def test_counter_download_contains_only_distribution_files(self):
        with ZipFile(BytesIO(counter_archive())) as files:
            self.assertIsNone(files.testzip())
            self.assertIn('Exerfries/scripts/ExerfriesCameraTest.pyw', files.namelist())
            self.assertIn('Exerfries/scripts/streamlabs_counter/detector.py', files.namelist())
            self.assertIn('Exerfries/static/cloud/lift-rep.webp', files.namelist())
            self.assertIn('Exerfries/README.md', files.namelist())
            for name in files.namelist():
                self.assertTrue(name.startswith('Exerfries/'))
                self.assertNotIn('.env', name)
                self.assertNotIn('..', name)
                self.assertTrue(name.endswith(('.md', '.py', '.pyw', '.webp', '.txt')))

    def test_no_camera_ownership_or_failed_game_gate_cannot_mutate_counts(self):
        counters, camera, overlay = Mock(), Mock(), Mock()
        camera.owns.return_value = False
        camera.snapshot.return_value = {}
        with self.assertRaisesRegex(ValueError, 'ownership'):
            camera_progress({'page_id': 'expired'}, counters, camera, overlay)
        with self.assertRaisesRegex(ValueError, 'League check'):
            queue_action({'action': 'start', 'manual': True}, counters, camera, overlay,
                         lambda: (False, 'busy'))
        self.assertFalse(counters.mock_calls)
        overlay.publish.assert_not_called()
        camera.update.assert_not_called()

    def test_webhook_retry_dispatches_once(self):
        request, notify = Mock(), Mock()
        request.seen_message_ids = set()
        timestamp = datetime.now(timezone.utc).isoformat()
        body = b'{"event":{}}'
        request.headers = {
            'Content-Length': str(len(body)),
            webhook.MESSAGE_ID_HEADER: 'test-id',
            webhook.MESSAGE_TYPE_HEADER: 'notification',
            webhook.MESSAGE_TIMESTAMP_HEADER: timestamp,
            webhook.MESSAGE_SIGNATURE_HEADER: webhook.build_hmac('test-id', timestamp, body, 'test-only'),
        }
        for _ in range(2):
            request.rfile = BytesIO(body)
            webhook.handle_callback(request, 'test-only', notify)
            request.send_response.assert_called_with(204)
        notify.assert_called_once_with({'event': {}, 'message_id': 'test-id'})

    def test_overlay_and_popup_use_distinct_start_positions_and_resume(self):
        for initial, header, expected in [(-1, '', -1), (0, 'invalid', 0), (0, '8', 8)]:
            with self.subTest(initial=initial, header=header):
                handler, source = Mock(), Mock()
                handler.headers = {'Last-Event-ID': header}
                source.wait_for_next.return_value = {'sequence': 9}
                PageHandler.send_event(handler, source, initial=initial)
                source.wait_for_next.assert_called_once_with(expected, timeout=25.0)
                body = handler.safe_write.call_args.args[0].decode()
                self.assertTrue(body.startswith('id: 9\ndata: '))
                self.assertEqual(json.loads(body.split('data: ')[1]), {'sequence': 9})

    def test_idle_stream_keeps_connection_alive(self):
        handler, source = Mock(), Mock()
        handler.headers = {}
        source.wait_for_next.return_value = None
        PageHandler.send_event(handler, source, initial=-1)
        handler.safe_write.assert_called_once_with(b'event: keepalive\ndata: {}\n\n')
