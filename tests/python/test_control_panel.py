from pathlib import Path
"""Regression coverage for the static control panel and asset boundary."""
import http.client
import json
import re
import tempfile
import threading
import unittest
from unittest.mock import patch
from http.server import ThreadingHTTPServer

from squat_capture.shared.web.control_panel import ASSETS, CONTROL_HTML, POPUP_HTML, OVERLAY_HTML, STATIC_ROOT, react_asset, react_page, static_asset
from squat_capture import twitch_eventsub_listener as server_module
from squat_capture.twitch_eventsub_listener import EventSubHandler
from squat_capture.local.state.app_stats import PersistentStats
from squat_capture.local.state.app_config import AppConfig
from squat_capture.local.twitch.twitch_eventsub_websocket import TwitchService


class ControlPanelTests(unittest.TestCase):
    def test_twitch_disconnect_persists_and_rejects_stale_credentials(self):
        with tempfile.TemporaryDirectory() as directory, patch.dict('os.environ', {
            'SQUAT_CAPTURE_DATA_DIR': directory, 'TWITCH_ACCESS_TOKEN': 'environment-token',
        }):
            config = AppConfig()
            config.update_identity({'id':'42', 'login':'streamer', 'profile_image_url':'https://example.com/avatar.png'})
            config.update({'target_reward_id':'reward-1'})
            generation = config.twitch_generation()
            service = TwitchService(config, lambda _: None)
            service.disconnect()
            self.assertEqual(service.status['state'], 'setup_required')
            self.assertFalse(config.update_tokens('stale', generation=generation))
            self.assertFalse(config.update_identity({'id':'42'}, generation=generation))
            restored = AppConfig()
            self.assertEqual(restored.get('twitch_access_token'), '')
            self.assertEqual(restored.get('broadcaster_login'), '')
            self.assertEqual(restored.get('target_reward_id'), 'reward-1')

    def test_supporter_avatars_caches_public_profile_images(self):
        config = unittest.mock.Mock()
        config.get.return_value = 'local-token'
        service = TwitchService(config, lambda _: None)
        with patch.object(service, '_request_with_refresh', return_value={'data': [
            {'id': '100', 'profile_image_url': 'https://example.com/avatar.png'},
            {'id': '200', 'profile_image_url': 'http://example.com/insecure.png'},
        ]}) as lookup:
            expected = {'100': 'https://example.com/avatar.png'}
            self.assertEqual(service.supporter_avatars(['100', '200']), expected)
            self.assertEqual(service.supporter_avatars(['100', '200']), expected)
            lookup.assert_called_once()

    def test_only_built_react_chunks_are_served(self):
        with tempfile.TemporaryDirectory() as folder:
            entry = Path(folder) / 'app.js'
            chunk = entry.parent / 'chunks' / 'CloudConsole-aB_3-x97.js'
            chunk.parent.mkdir()
            chunk.touch()
            prefix = '/assets/react/chunks/'
            self.assertIsNone(react_asset(prefix + chunk.name, entry))
            entry.touch()
            self.assertEqual(react_asset('/assets/react/app.js', entry), entry)
            self.assertEqual(react_asset(prefix + chunk.name, entry), chunk)
            for bad in ('../app.js', 'nested/' + chunk.name, chunk.name + '.map',
                        'missing-abcd1234.js', 'app.js', '..%2Fapp.js'):
                self.assertIsNone(react_asset(prefix + bad, entry))

    def test_react_mount_and_no_build_fallback(self):
        with patch('squat_capture.shared.web.control_panel.REACT_ENTRY') as entry:
            entry.is_file.return_value = False
            self.assertEqual(react_page(OVERLAY_HTML), OVERLAY_HTML)
            entry.is_file.return_value = True
            page = react_page(OVERLAY_HTML, surface='local-overlay')
        self.assertIn('id="react-root" data-surface="local-overlay"', page)
        self.assertIn('id="legacy-overlay"', page)
        self.assertIn('/assets/react/app.js', page)
        self.assertNotIn('/static/overlay/overlay.js', page)

    def test_capture_overlay_assets_are_external(self):
        for html in (POPUP_HTML, OVERLAY_HTML, server_module.build_refresh_overlay_html()):
            self.assertNotIn('<style>', html)
            self.assertNotIn('<script>', html)
            self.assertNotRegex(html, r'%[A-Z_]+%')
            for asset in re.findall(r'(?:src|href)="(/static/[^"]+)"', html):
                self.assertIsNotNone(static_asset(asset), asset)

    def test_refresh_first_frame_and_escaping(self):
        with patch.object(server_module.OVERLAY_STATE, 'snapshot', return_value={
            'status': 'active', 'user_name': '<script>bad</script>', 'reward_title': 'Reps'
        }), patch.object(server_module.POPUP_STATE, 'progress_snapshot', return_value={
            'squat_count': 3, 'squat_target': 10
        }):
            html = server_module.build_refresh_overlay_html('#00ff00')
        self.assertIn('--page-background: #00ff00; --progress: 30%', html)
        self.assertIn('&lt;script&gt;bad&lt;/script&gt;', html)
        self.assertIn('class="count">3</div>', html)
        self.assertNotRegex(html, r'%[A-Za-z_][A-Za-z_()]*%')

    def test_template_uses_modules(self):
        self.assertIn('type="module" src="/static/control/js/app.js"', CONTROL_HTML)
        self.assertNotIn('<style>', CONTROL_HTML)
        self.assertNotIn('<script>', CONTROL_HTML)
        ids = re.findall(r'\bid="([^"]+)"', CONTROL_HTML)
        self.assertEqual(len(ids), len(set(ids)))

    def test_camera_surface_uses_studio_and_clean_feed(self):
        camera_css = (STATIC_ROOT / 'capture/camera.css').read_text(encoding='utf-8')
        monitor = (STATIC_ROOT / 'capture/monitor.js').read_text(encoding='utf-8')
        feed = (STATIC_ROOT / 'capture/feed.html').read_text(encoding='utf-8')
        self.assertIn('.studio-empty', camera_css)
        self.assertIn('${copy.outputSetupButton}', monitor)
        captions = (STATIC_ROOT / 'capture/resourceProvider/monitor.js').read_text(encoding='utf-8')
        self.assertIn('Streamlabs setup', captions)
        self.assertIn('background: transparent', feed)

    def test_assets_and_imports_are_shipped(self):
        for url, (relative, mime) in ASSETS.items():
            body, actual_mime = static_asset(url)
            self.assertTrue(body)
            self.assertEqual(mime, actual_mime)
            if relative.endswith('.js'):
                for module in re.findall(r"^import[^\n]+from ['\"]([^'\"]+)['\"]", body.decode(), re.MULTILINE):
                    target = STATIC_ROOT / module.removeprefix('/static/') if module.startswith('/static/') else (STATIC_ROOT / relative).parent / module
                    shipped = '/static/' + target.resolve().relative_to(STATIC_ROOT.resolve()).as_posix()
                    self.assertIn(shipped, ASSETS)

    def test_arbitrary_paths_are_not_assets(self):
        for path in ['/static/../app_config.py', '/static/%2e%2e/app_config.py',
                     '/static/js/../../config.json', '/static/package.json',
                     '/static/js/app.js/extra', '/static/missing.js']:
            self.assertIsNone(static_asset(path))

    def test_http_routes_and_mime(self):
        class QuietHandler(EventSubHandler):
            def log_message(self, *args):
                pass

        server = ThreadingHTTPServer(('127.0.0.1', 0), QuietHandler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            for path, status, mime in [('/control', 200, 'text/html'),
                                       ('/api/web-config', 200, 'application/json'),
                                       ('/api/broadcast-overlay', 200, 'application/json'),
                                       ('/control/', 200, 'text/html'),
                                       ('/capture/', 200, 'text/html'),
                                       ('/capture', 200, 'text/html'),
                                       ('/camera-overlay', 200, 'text/html'),
                                       ('/camera-feed', 200, 'text/html'),
                                       ('/static/capture/feed.js', 200, 'text/javascript'),
                                       ('/static/capture/monitor.js', 200, 'text/javascript'),
                                       ('/squat-popup', 200, 'text/html'),
                                       ('/overlay', 200, 'text/html'),
                                       ('/overlay/', 200, 'text/html'),
                                       ('/overlay-refresh', 200, 'text/html'),
                                       ('/overlay-key', 200, 'text/html'),
                                       ('/overlay-magenta-key', 200, 'text/html'),
                                       ('/static/control/js/app.js', 200, 'text/javascript'),
                                       ('/static/control/mascot.png', 200, 'image/png'),
                                       ('/static/control/squat-cat-original.svg', 200, 'image/svg+xml'),
                                       ('/static/control/squat-cat.png', 200, 'image/png'),
                                       ('/static/control/js/squat-cat.js', 200, 'text/javascript'),
                                       ('/static/js/app.js?v=1', 200, 'text/javascript'),
                                       ('/static/css/tokens.css', 200, 'text/css'),
                                       ('/static/../app_config.py', 404, 'text/html')]:
                connection = http.client.HTTPConnection(*server.server_address, timeout=3)
                try:
                    connection.request('GET', path)
                    response = connection.getresponse()
                    self.assertEqual(response.status, status)
                    self.assertTrue(response.getheader('Content-Type').startswith(mime))
                    body = response.read()
                    self.assertTrue(body)
                    if path == '/api/web-config':
                        config = json.loads(body)
                        self.assertEqual(set(config), {'popupEventsPath', 'squatProgressPath', 'squatCompletePath', 'defaultSquatTarget', 'popupVersion', 'overlayEventsPath', 'overlayStatePath'})
                        self.assertEqual(config['popupEventsPath'], server_module.POPUP_EVENTS_PATH)
                    if status == 200 and path.startswith('/static/'):
                        self.assertEqual(response.getheader('X-Content-Type-Options'), 'nosniff')
                finally:
                    connection.close()

            def signal(method, key, payload=None, **extra_headers):
                connection = http.client.HTTPConnection(*server.server_address, timeout=3)
                try:
                    connection.request(method, '/api/camera-feed',
                                       json.dumps(payload) if payload is not None else None,
                                       {'X-Camera-Feed-Key': key, 'Content-Type': 'application/json', **extra_headers})
                    response = connection.getresponse()
                    return response.status, json.loads(response.read())
                finally:
                    connection.close()

            feed_key, other_key = '1' * 36, '2' * 36
            offer = {'id': '3' * 36, 'type': 'offer', 'sdp': 'v=0'}
            answer = {**offer, 'type': 'answer'}
            self.assertEqual(signal('POST', feed_key, offer)[0], 200)
            self.assertEqual(signal('GET', other_key), (200, {'sessions': []}))
            self.assertEqual(signal('POST', feed_key, answer)[0], 200)
            self.assertEqual(signal('GET', feed_key)[1]['sessions'][0]['answer']['type'], 'answer')
            self.assertEqual(signal('GET', feed_key, **{'Sec-Fetch-Site': 'cross-site'})[0], 403)

            def queue_action(**payload):
                connection = http.client.HTTPConnection(*server.server_address, timeout=3)
                try:
                    connection.request('POST', '/api/queue', json.dumps(payload),
                                       {'Content-Type': 'application/json'})
                    response = connection.getresponse()
                    return response.status, json.loads(response.read())
                finally:
                    connection.close()

            with tempfile.TemporaryDirectory() as directory, \
                 patch.dict('os.environ', {'SQUAT_CAPTURE_DATA_DIR': directory}), \
                 patch.object(server_module, 'CAMERA_CONTROL') as camera, \
                 patch.object(server_module, 'OVERLAY_STATE'), \
                 patch.object(server_module, 'should_trigger_popup_from_riot_check', return_value=(True, '')):
                camera.snapshot.return_value = {'telemetry': {'camera_live': False}}
                with patch.object(server_module, 'APP_STATS', PersistentStats()):
                    self.assertEqual(queue_action(action='add', target=101)[0], 400)
                    status, queue = queue_action(action='add', target=10)
                    self.assertEqual(status, 200)
                    item_id = queue['items'][0]['id']
                    self.assertEqual(queue_action(action='start')[0], 400)
                    self.assertEqual(queue_action(action='start', manual=True)[0], 200)
                    status, queue = queue_action(action='rep', item_id=item_id, delta=1)
                    self.assertEqual((status, queue['items'][0]['done']), (200, 1))
                    self.assertEqual(queue_action(action='pause')[0], 200)
                    status, queue = queue_action(action='rep', item_id=item_id, delta=-1)
                    self.assertEqual((status, queue['items'][0]['done']), (200, 0))
        finally:
            server.shutdown()
            server.server_close()
            thread.join()


if __name__ == '__main__':
    unittest.main()
