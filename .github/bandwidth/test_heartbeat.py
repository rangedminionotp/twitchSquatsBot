import unittest
from unittest.mock import patch
from urllib.error import URLError

import heartbeat


class HeartbeatTests(unittest.TestCase):
    url = 'https://hc-ping.com/12345678-1234-1234-1234-123456789012'

    def setUp(self):
        self.opener = self.enterContext(patch('heartbeat.build_opener')).return_value
        self.enterContext(patch('heartbeat.time.sleep'))
        self.response = self.opener.open.return_value.__enter__.return_value
        self.response.status = 200
        self.response.read.return_value = b'OK'

    def test_no_configuration_or_invalid_target(self):
        heartbeat.notify('')
        for url in (self.url + '/fail', self.url + '?other', self.url.replace('hc-ping', 'elsewhere')):
            with self.assertRaises(SystemExit):
                heartbeat.notify(url)
        self.opener.open.assert_not_called()

    def test_only_send_an_empty_get(self):
        heartbeat.notify(self.url)
        req = self.opener.open.call_args.args[0]
        self.assertEqual(req.full_url, self.url)
        self.assertEqual(req.get_method(), 'GET')
        self.assertIsNone(req.data)
        self.assertEqual(req.headers, {})

    def test_bad_ack_and_errors_are_redacted(self):
        self.response.read.return_value = b'OK (not found)'
        with self.assertRaises(SystemExit):
            heartbeat.notify(self.url)
        self.assertEqual(self.opener.open.call_count, 3)
        self.opener.open.side_effect = URLError(self.url)
        with self.assertRaises(SystemExit) as e:
            heartbeat.notify(self.url)
        self.assertNotIn(self.url, str(e.exception))
