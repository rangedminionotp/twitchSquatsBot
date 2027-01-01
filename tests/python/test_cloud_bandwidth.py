"""Traffic protection tests. Only local, disposable accounts and loopback HTTP."""
import http.client
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import Mock, patch
from urllib.parse import urlsplit

import test_cloud
from squat_capture.cloud.web.routes.asset_routes import MIME, STATIC
from squat_capture.cloud.web.traffic.bandwidth import BandwidthGuard, MIB, parse_guard
from squat_capture.cloud.web.traffic.download_budget import DownloadBudget
from squat_capture.cloud.overlay.studio.studio_schema import MEDIA


class MonthlyTrafficTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / 'temp'
        self.now = datetime(2026, 12, 31, 23, 59, tzinfo=timezone.utc)

    def guard(self, config):
        return BandwidthGuard(self.path, config, lambda: self.now)

    def test_config_and_disabled(self):
        for value in ('-1', '5120,2026-13:1', '0,2026-01:0', '5120,90', '5GB'):
            with self.assertRaises(ValueError):
                parse_guard(value)
        guard = self.guard('0')
        self.assertTrue(guard.charge(999999999))
        self.assertFalse(Path(guard.path).exists())

    def test_utc_month_and_restart(self):
        config = '5120,2026-12:4480'
        guard = self.guard(config)
        self.assertEqual(guard.notice(), {'level':80, 'percent':87, 'limit_mib':5120})
        self.assertTrue(guard.charge(125*MIB))
        self.assertEqual(guard.level(), 90)
        restarted = self.guard(config)
        self.assertEqual(restarted.level(), 90)
        self.assertGreaterEqual(restarted.used, guard.used)
        self.assertLessEqual(restarted.used - guard.used, guard.BLOCK)
        self.now = datetime(2027, 1, 1, tzinfo=timezone.utc)
        self.assertEqual(restarted.level(), 0)
        self.assertEqual(restarted.used, 0)
        self.assertIsNone(restarted.notice())

    def test_concurrent_cutoff_cannot_overshoot(self):
        guard = self.guard('100,2026-12:97')
        with ThreadPoolExecutor(max_workers=6) as pool:
            successes = list(pool.map(lambda _:guard.charge(150000), range(16)))
        self.assertEqual(successes.count(True), 6)
        self.assertEqual(guard.level(), 98)
        self.assertFalse(guard.charge(1))
        self.assertEqual(self.guard('100').level(), 98)

    def test_bad_ledger_fails_closed(self):
        with patch('sqlite3.connect', side_effect=sqlite3.OperationalError()):
            guard = self.guard('5120')
            self.assertFalse(guard.charge(200))
            self.assertEqual(guard.level(), 98)

    @unittest.skipUnless(test_cloud.Fernet, 'Requires cloud dependencies')
    def test_background_workers_stop_and_restart(self):
        from squat_capture.cloud.server import CloudServer
        guard = self.guard('100')
        worker, replacement = Mock(), Mock()
        runtime = Mock(side_effect=[(Mock(), [worker]), (Mock(), [replacement])])
        with CloudServer(('127.0.0.1',0), runtime, guard) as server:
            server.service_actions()
            worker.start.assert_called_once()
            self.assertFalse(guard.charge(100*MIB))
            server.service_actions()
            server.service_actions()
            worker.stop.assert_called_once()
            replacement.start.assert_not_called()
            self.now = datetime(2027, 1, 1, tzinfo=timezone.utc)
            server.service_actions()
            replacement.start.assert_called_once()
            server.stop_workers()


@unittest.skipUnless(test_cloud.Fernet, 'Requires cloud dependencies')
class TrafficHTTPTests(unittest.TestCase):
    def setUp(self):
        self.app = test_cloud.CloudTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.call = self.app.call
        self.owner = self.app.a
        self.handler = self.app.server.RequestHandlerClass

    def stage(self, percent):
        self.guard = BandwidthGuard(self.app.store.path, '100,2026-12:' + str(percent),
                                    lambda: datetime(2026,12,15,tzinfo=timezone.utc))
        self.handler.traffic = self.guard
        self.assertEqual(self.guard.level(), percent)

    def test_notice_private_and_cached(self):
        self.stage(80)
        import json
        for url in ('/api/me','/api/me?console=1'):
            _, body, headers = self.call(url, token=self.owner)
            self.assertEqual(json.loads(body)['bandwidth']['level'], 80)
            self.assertNotIn('bandwidth', json.loads(self.call(url, token=self.app.b)[1]))
            previous = self.guard.used
            self.assertEqual(self.call(url, token=self.owner, headers={'If-None-Match':dict(headers)['ETag']})[0], 304)
            self.assertGreater(self.guard.used, previous)
        self.assertEqual(self.call('/assets/fry-day.webm')[0], 200)

    def test_activity_mascot_animates_under_media_guard(self):
        self.stage(90)
        base = '/assets/Exerfries-Squat-Inspector'
        status, body, headers = self.call(base + '.webp')
        self.assertEqual(status, 200)
        self.assertEqual(dict(headers)['Content-Type'], 'image/webp')
        self.assertLess(len(body), 128_000)
        self.assertIn(b'ANIM', body)
        self.assertEqual(self.call(base + '-still.gif')[0], 200)
        status, body, headers = self.call(base + '.gif')
        self.assertEqual(status, 200)
        self.assertEqual(dict(headers)['Content-Type'], 'image/gif')
        self.assertLess(len(body), 128_000)
        self.assertGreater(body.count(b'\x21\xf9\x04'), 1)

    def test_overlay_animations_under_media_guard(self):
        self.stage(90)
        before = self.guard.used
        for url in sorted(MEDIA):
            original = STATIC / Path(url).name
            if original.suffix not in ('.webm', '.webp'):
                continue
            with self.subTest(url=url):
                mime = MIME[original.suffix]
                status, body, headers = self.call(url)
                self.assertEqual(status, 200)
                self.assertEqual(dict(headers)['Content-Type'], mime)
                self.assertLess(len(body), 128_000)
                if DownloadBudget.large(mime, original.stat().st_size):
                    self.assertEqual(body, (STATIC / 'compact' / original.name).read_bytes())
                    if mime == 'video/webm':
                        self.assertIn(b'V_VP9', body)
                        self.assertIn(b'A_OPUS', body)
                    else:
                        self.assertIn(b'ANMF', body)
                else:
                    self.assertEqual(body, original.read_bytes())
        self.assertGreater(self.guard.used, before)

    def test_media_guard_revalidates_against_selected_file(self):
        url = '/assets/fry-day.webm'
        status, body, headers = self.call(url)
        self.assertEqual(status, 200)
        self.assertEqual(body, (STATIC / 'fry-day.webm').read_bytes())
        full_tag = dict(headers)['ETag']
        self.stage(90)
        status, body, headers = self.call(url, headers={'If-None-Match': full_tag})
        self.assertEqual(status, 200)
        self.assertLess(len(body), 128_000)
        small_tag = dict(headers)['ETag']
        self.assertNotEqual(full_tag, small_tag)
        self.assertEqual(self.call(url, headers={'If-None-Match': small_tag})[0], 304)
        self.assertEqual(self.call('/assets/compact/fry-day.webm')[0], 404)

    def test_protect_media_then_public_pages(self):
        self.stage(90)
        self.assertEqual(self.call('/assets/home-fries.png')[0], 503)
        self.assertEqual(self.call('/downloads/Exerfries-Windows.zip', token=self.owner)[0], 503)
        self.assertEqual(self.call('/assets/cloud.css')[0], 200)
        self.assertEqual(self.call('/')[0], 200)
        self.stage(95)
        for url in ('/','/leaderboard/example','/api/leaderboard/example','/viewer','/auth/twitch',
                    '/assets/cloud.css','/assets/react/app.js','/assets/fry-day.webm'):
            status, raw, headers = self.call(url)
            self.assertEqual(status, 503, url)
            self.assertEqual(dict(headers)['X-Exerfries-Paused'], '1')
            self.assertLess(len(raw), 100)
        for url in ('/', '/assets/cloud.css', '/api/me'):
            self.assertEqual(self.call(url, token=self.owner)[0], 200)
        overlay = self.app.store.rotate_overlay('11')
        self.assertEqual(self.call('/api/overlay/' + overlay)[0], 200)

    def test_emergency_blocks_writes_and_allows_health(self):
        self.stage(98)
        previous = self.app.store.profile('11')
        for path in ['/api/owed','/eventsub','/desktop/sync','/api/camera-feed']:
            self.assertEqual(self.call(path,'POST',self.owner,{'owed':99})[0],503)
        self.assertEqual(self.app.store.profile('11'), previous)
        self.assertEqual(self.call('/health')[0], 200)
        self.assertEqual(self.call('/api/me',token=self.owner)[0], 503)
        self.assertEqual(self.call('/assets/cloud.css',token=self.owner)[0], 503)
        self.assertEqual(self.call('/assets/fry-day.webm',token=self.owner)[0], 503)

    def test_stream_billed_and_closed_on_emergency(self):
        self.stage(80)
        headers = {'Host':urlsplit(self.app.settings.origin).netloc,'Accept':'text/event-stream',
                   'Cookie':'sc_session='+self.owner}
        with closing(http.client.HTTPConnection(*self.app.server.server_address,timeout=7)) as conn:
            conn.request('GET','/api/me/events',headers=headers)
            response = conn.getresponse()
            self.assertEqual(response.status, 200)
            self.assertTrue(response.readline().startswith(b'data: '))
            response.readline()
            self.assertGreater(self.guard.used, 80*MIB + 320)
            self.guard.charge(20*MIB)
            self.app.store.console_updates.notify('11')
            self.assertEqual(response.read(), b'')
