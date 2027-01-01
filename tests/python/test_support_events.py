import os
import tempfile
import unittest
from unittest.mock import patch

from squat_capture.local.state.app_config import AppConfig
from squat_capture.local.state.app_stats import PersistentStats
from squat_capture.shared.support.support_events import SupportService, validate_support_settings


class SupportTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.env = patch.dict(os.environ, {"SQUAT_CAPTURE_DATA_DIR": self.temp.name})
        self.env.start()
        self.config = AppConfig()
        self.stats = PersistentStats()
        self.service = SupportService(self.config, self.stats, lambda _: None)

    def tearDown(self):
        self.env.stop()
        self.temp.cleanup()

    def test_broadcast_snapshot_shows_top_three_without_payment_details(self):
        self.stats.observe_stream('live-1', 'live')
        self.stats.enqueue('manual:1', 'Streamer', 'Manual set', 10, manual=True)
        queue = self.stats.set_queue_active(True)
        self.stats.record_count('camera:1', 6, queue['run'])
        for index, (viewer, count) in enumerate([('A', 5), ('B', 20), ('A', 25), ('C', 15), ('D', 10)]):
            self.stats.add_support(f'subs:{index}', count, contribution={
                'viewer':viewer, 'twitch_user_id':'123', 'quantity':'1', 'kind':'subs',
            })
        state = self.stats.broadcast_snapshot()
        self.assertEqual(state['current_set']['done'], 6)
        self.assertEqual(state['supporters'], [{'viewer':'A','added':30}, {'viewer':'B','added':20}, {'viewer':'C','added':15}])
        self.assertEqual(state['latest_support'], {'viewer':'D','added':10})
        self.assertNotIn('session_support', state)
        self.stats.set_queue_active(False)
        paused = self.stats.broadcast_snapshot()
        self.assertEqual(paused['mode'], 'paused')
        self.assertEqual(paused['current_set']['done'], 6)

    @patch('squat_capture.local.state.app_stats.time.monotonic')
    def test_broadcast_completion_expires_after_three_seconds(self, clock):
        clock.return_value = 10
        self.stats.enqueue('a', 'Viewer', 'First', 1)
        self.stats.enqueue('b', 'Viewer', 'Next', 10)
        self.assertEqual(self.stats.broadcast_snapshot()['mode'], 'standby')
        run = self.stats.set_queue_active(True)['run']
        self.stats.record_count('camera:test', 1, run)
        snapshot = self.stats.broadcast_snapshot()
        self.assertEqual(snapshot['completed_set'], {'id':'a','done':1,'target':1,'remaining_ms':3000})
        self.assertEqual(snapshot['current_set']['id'], 'b')
        clock.return_value = 13
        self.assertIsNone(self.stats.broadcast_snapshot()['completed_set'])
        self.assertEqual(self.stats.broadcast_snapshot()['mode'], 'counting')

    def test_stream_support_defaults_match_requested_schedule(self):
        self.assertEqual(self.config.get('subs_enabled'),'1')
        self.assertEqual(self.config.get('subs_squats'),'5')
        self.assertEqual(self.config.get('bits_enabled'),'1')
        self.assertEqual(self.config.get('bits_unit'),'500')
        self.assertEqual(self.config.get('bits_squats'),'10')
        self.assertEqual(self.config.get('bits_bundle_enabled'),'1')
        self.assertEqual(self.config.get('bits_bundle_unit'),'1000')
        self.assertEqual(self.config.get('bits_bundle_squats'),'30')
        for amount,expected in ((499,0),(500,10),(999,10),(1000,30),(1499,30),(1500,40),(2000,60)):
            with self.subTest(amount=amount):
                self.assertEqual(self.service.preview('bits',amount)['delta'],expected)

    def test_stream_support_total_and_rows_follow_broadcast(self):
        self.config.update_identity({'id':'42', 'login':'streamer'})
        self.config.update({'streamlabs_enabled':'1'})
        self.stats.observe_stream('42:one', 'live')
        gift = {'subscription':{'type':'channel.subscription.gift'}, 'message_id':'gift-1',
                'event':{'broadcaster_user_id':'42', 'user_id':'100', 'user_name':'Viewer', 'total':2}}
        self.service.twitch(gift)
        self.service.twitch(gift)
        self.service.twitch({'subscription':{'type':'channel.cheer'}, 'message_id':'cheer-1',
                            'event':{'broadcaster_user_id':'42', 'is_anonymous':True, 'user_name':'Hidden', 'bits':500}})
        self.service.streamlabs({'type':'donation', 'message':[{'id':'tip-1', 'name':'Tipper', 'amount':'5.00', 'currency':'USD'}]})
        reloaded = PersistentStats()
        reloaded.observe_stream('42:one', 'live')
        snapshot = reloaded.control_snapshot()
        self.assertEqual(snapshot['session_added'], 30)
        self.assertEqual(snapshot['owed_squats'], 30)
        self.assertEqual([(row['viewer'], row['kind'], row['quantity'], row['added']) for row in snapshot['session_support']],
                         [('Tipper','streamlabs','5.00',10), ('Anonymous','bits','500',10), ('Viewer','gift_subs','2',10)])
        self.assertNotIn('session_support', reloaded.snapshot())
        self.assertEqual(snapshot['session_support'][2]['twitch_user_id'], '100')
        self.assertNotIn('twitch_user_id', snapshot['session_support'][1])
        self.stats.observe_stream(status='offline')
        self.service.add('subs', 'offline-1', viewer='Offline viewer')
        self.assertEqual(self.stats.control_snapshot()['session_added'], 30)
        self.stats.observe_stream('42:two', 'live')
        self.assertEqual(self.stats.control_snapshot()['session_added'], 0)
        self.assertEqual(self.stats.control_snapshot()['session_support'], [])
        self.assertEqual(self.stats.snapshot()['owed_squats'], 35)

    def test_opt_in_and_independent_rules(self):
        self.service.add("bits", "disabled", 100)
        self.assertEqual(self.stats.snapshot()["owed_squats"], 0)
        self.config.update({"bits_enabled": "1", "bits_unit": "100", "bits_squats": "3",
                            "streamlabs_enabled": "1", "streamlabs_unit": "2.50", "streamlabs_squats": "4"})
        self.service.add("bits", "a", 250)
        self.service.add("streamlabs", "b", "5.01", "USD")
        self.service.add("streamlabs", "c", "100", "EUR")
        self.assertEqual(self.stats.snapshot()["owed_squats"], 14)
        self.assertEqual(self.stats.snapshot()["completed_squats"], 0)

    def test_durable_dedup_and_manual_edits(self):
        self.config.update({"subs_enabled": "1", "subs_squats": "5"})
        self.service.add("subs", "same")
        self.stats.set_counters(owed=1)
        reloaded = PersistentStats()
        SupportService(self.config, reloaded, lambda _: None).add("subs", "same")
        self.assertEqual(reloaded.snapshot()["owed_squats"], 1)

    def test_bits_bundles_preview_events_and_restart(self):
        self.config.update({'bits_enabled':'1','bits_unit':'100','bits_squats':'1',
                            'bits_bundle_enabled':'1','bits_bundle_unit':'1000','bits_bundle_squats':'15',
                            'broadcaster_id':'owner'})
        self.stats.set_counters(owed=100)
        original = self.stats.path.read_bytes()
        for amount, expected in [(0,0),(99,0),(100,1),(499,4),(500,5),(999,9),
                                 (1000,15),(1099,15),(1200,17),(2000,30),(2500,35)]:
            with self.subTest(amount=amount):
                self.assertEqual(self.service.preview('bits',amount)['delta'],expected)
        self.assertEqual(self.stats.path.read_bytes(),original,'Preview must not write counts')
        event={'subscription':{'type':'channel.cheer'},'message_id':'one-cheer',
               'event':{'broadcaster_user_id':'owner','bits':1200}}
        self.service.twitch(event)
        self.service.twitch(event)
        restored=PersistentStats()
        service=SupportService(AppConfig(),restored,lambda _:None)
        service.twitch(event)
        self.assertEqual(restored.snapshot()['owed_squats'],117)
        self.assertEqual(restored.queue_snapshot()['items'],[])
        service.add('bits','separate-a',500);service.add('bits','separate-b',500)
        self.assertEqual(restored.snapshot()['owed_squats'],127,'Separate Cheers do not form a bundle')
        self.config.update({'bits_bundle_enabled':'0'})
        self.assertEqual(self.service.preview('bits',1200)['delta'],12,'Disabled bundle keeps legacy rate')

    def test_bits_bundle_settings_are_validated_before_saving(self):
        self.config.update({'bits_enabled':'1','bits_unit':'100','bits_squats':'1',
                            'bits_bundle_enabled':'1','bits_bundle_unit':'1000','bits_bundle_squats':'15'})
        original=self.config.path.read_bytes()
        for patch_values in ({'bits_bundle_unit':'100'}, {'bits_bundle_unit':'150'},
                             {'bits_bundle_unit':'1000.5'}, {'bits_bundle_squats':'0'},
                             {'bits_bundle_squats':'NaN'}, {'bits_bundle_enabled':'true'},
                             {'bits_unit':'300'}):
            with self.subTest(values=patch_values), self.assertRaises(ValueError):
                self.config.update(patch_values)
            self.assertEqual(self.config.path.read_bytes(),original)
            self.assertEqual(self.config.get('bits_unit'),'100')
        for amount in (-1, 1.5, 'Infinity', 'NaN'):
            with self.assertRaises(ValueError):self.service.preview('bits',amount)

    def test_subscription_only_settings_survive_restart(self):
        self.config.update({"subs_enabled": "1", "subs_squats": "10", "broadcaster_id": "owner",
                            "bits_enabled": "1", "streamlabs_enabled": "1", "streamelements_enabled": "1"})
        self.config.update({"bits_enabled": "0", "streamlabs_enabled": "0", "streamelements_enabled": "0"})
        self.stats.set_counters(owed=100)
        restored = PersistentStats()
        service = SupportService(AppConfig(), restored, lambda _: None)
        for kind, event in [("channel.subscribe", {"is_gift": False}),
                            ("channel.subscription.gift", {"total": 2}),
                            ("channel.cheer", {"bits": 1000})]:
            service.twitch({"subscription": {"type": kind}, "message_id": kind,
                            "event": {"broadcaster_user_id": "owner", **event}})
        for source in ("bits", "streamlabs", "streamelements"):
            self.assertEqual(service.preview(source, 100, "USD")["delta"], 0)
            service.add(source, "disabled-event", 100, "USD")
        self.assertEqual(restored.snapshot()["owed_squats"], 130)
        restored.enqueue("reward", "Viewer", "10 squats", 10)
        self.assertEqual(restored.snapshot()["owed_squats"], 130)
        self.assertEqual(restored.queue_snapshot()["items"][0]["target"], 10)

    def test_gifts_are_not_counted_twice(self):
        self.config.update({"subs_enabled": "1", "broadcaster_id": "owner"})
        for kind, event in [("channel.subscribe", {"is_gift": True}),
                            ("channel.subscription.gift", {"total": 10}),
                            ("channel.subscribe", {"is_gift": False})]:
            self.service.twitch({"subscription": {"type": kind}, "message_id": kind,
                                 "event": {"broadcaster_user_id": "owner", **event}})
        self.assertEqual(self.stats.snapshot()["owed_squats"], 55)

    def test_provider_payloads(self):
        self.config.update({"streamlabs_enabled": "1", "streamelements_enabled": "1", "streamelements_channel": "room"})
        sl = {"type": "donation", "message": [{"id": 42, "amount": "3.50", "currency": "USD"}]}
        se = {"type": "message", "topic": "channel.tips", "data": {"_id": "tip", "channel": "room",
              "status": "success", "donation": {"amount": 4.2, "currency": "USD"}}}
        for _ in range(2):
            self.service.streamlabs(sl)
            self.service.streamelements(se)
        self.service.streamlabs({**sl, "for": "twitch_account"})
        self.service.streamelements({**se, "data": {**se["data"], "_id": "pending", "status": "pending"}})
        self.assertEqual(self.stats.snapshot()["owed_squats"], 14)

    def test_invalid_settings_are_atomic_and_tokens_masked(self):
        self.config.update({"subs_enabled":"0"})
        for value in ("NaN", "Infinity", "-1", "0", "1.5"):
            with self.assertRaises(ValueError):
                self.config.update({"subs_enabled": "1", "subs_squats": value})
            self.assertEqual(self.config.get("subs_enabled"), "0")
        self.config.update({"streamlabs_token": "test-secret"})
        self.assertEqual(self.config.public()["streamlabs_token"], "configured")
        self.config.update({"streamlabs_token": "configured"})
        self.assertEqual(self.config.get("streamlabs_token"), "test-secret")

    def test_zero_and_malformed_amounts(self):
        self.config.update({"bits_enabled": "1"})
        for amount in ("NaN", "Infinity", "-1", None, "bad", 0, 99):
            self.service.add("bits", str(amount), amount)
        self.service.add("bits", None, 100)
        self.assertEqual(self.stats.snapshot()["owed_squats"], 0)

    def test_failed_write_can_retry(self):
        with patch.object(self.stats, "_save", side_effect=OSError("disk")):
            with self.assertRaises(OSError):
                self.stats.add_support("x", 3)
        self.stats.add_support("x", 3)
        self.assertEqual(self.stats.snapshot()["owed_squats"], 3)

    def test_preview_never_changes_real_data(self):
        self.config.update({"subs_enabled": "1", "subs_squats": "10"})
        self.stats.set_counters(owed=774)
        before = self.stats.path.read_bytes()
        self.assertEqual(self.service.preview("subs", 5)["delta"], 50)
        self.assertEqual(self.stats.path.read_bytes(), before)
        self.assertEqual(self.service.diagnostics(), [])
        with self.assertRaises(ValueError):
            self.service.preview("unknown", 1)

    def test_activity_persistence_and_duplicate_diagnostics(self):
        self.config.update({"subs_enabled": "1"})
        self.service.add("subs", "secret-event-id")
        self.service.add("subs", "secret-event-id")
        restored = PersistentStats()
        self.assertEqual(len(restored.activity()), 1)
        self.assertEqual(restored.activity()[0]["amount"], 5)
        self.assertNotIn("secret-event-id", str(restored.activity()))
        self.assertEqual(self.service.diagnostics()[0]["reason"], "Ignored: duplicate event")

    def test_health_does_not_confuse_login_with_listening(self):
        from squat_capture.local.twitch.twitch_eventsub_websocket import TwitchService, REDEMPTION_TYPE
        self.config.update({"subs_enabled": "1"})
        service = TwitchService(self.config, lambda _: None)
        service.auth_state = "success"
        self.assertEqual(service.health()["listeners"][1]["state"], "attention")
        service.status = {"state": "connected", "message": "Listening"}
        service.listening_types = {REDEMPTION_TYPE, "channel.subscribe", "channel.subscription.gift"}
        self.assertEqual(service.health()["listeners"][1]["state"], "ready")
        service.listening_types.discard("channel.subscription.gift")
        self.assertEqual(service.health()["listeners"][1]["state"], "attention")

    def test_stream_read_refreshes_an_expired_token_once(self):
        from squat_capture.local.twitch.twitch_eventsub_websocket import TwitchService, TwitchHTTPError
        self.config.update_tokens("expired", "refresh-one")
        service = TwitchService(self.config, lambda _: None)
        responses = [TwitchHTTPError(401, "expired"),
                     {"access_token": "fresh", "refresh_token": "refresh-two"},
                     {"data": [{"id": "stream"}]}]
        with patch("squat_capture.local.twitch.twitch_eventsub_websocket._request_json", side_effect=responses) as request:
            result = service._request_with_refresh("https://api.twitch.tv/helix/streams")
        self.assertEqual(result["data"][0]["id"], "stream")
        self.assertEqual(self.config.get("twitch_access_token"), "fresh")
        self.assertEqual(self.config.get("twitch_refresh_token"), "refresh-two")
        self.assertEqual(request.call_count, 3)


if __name__ == "__main__":
    unittest.main()
