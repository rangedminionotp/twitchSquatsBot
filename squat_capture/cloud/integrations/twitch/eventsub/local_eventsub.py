"""Owner-only EventSub WebSocket for the loopback cloud development server."""
import json
import threading
from datetime import datetime
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

import websocket

from squat_capture.cloud.integrations.twitch.eventsub.events import debt_notification
from squat_capture.cloud.integrations.twitch.eventsub.subscriptions import has_points, SCOPES, desired


EVENTSUB_HOST = 'eventsub.wss.twitch.tv'
EVENTSUB_URL = f'wss://{EVENTSUB_HOST}/ws'


class LocalEventSub:
    def __init__(self, store, tokens, client_id, owner):
        self.store, self.tokens, self.client_id, self.owner = store, tokens, client_id, owner
        self.stopping = threading.Event()
        self.thread = threading.Thread(target=self.run, daemon=True, name='local-eventsub')

    def start(self):
        self.thread.start()

    def stop(self):
        self.stopping.set()
        self.thread.join(timeout=2)

    def run(self):
        while not self.stopping.is_set():
            try:
                self.tick()
            except Exception:
                self.store.listener_message(self.owner, 'service_unavailable')
            self.stopping.wait(3)

    def tick(self):
        if not self.store.listener(self.owner)['enabled']:
            return
        if self.tokens.check(self.owner) != 'connected':
            self.store.listener_message(self.owner, 'reconnect_required')
            return
        kinds = self.desired_kinds()
        if not kinds:
            self.store.listener_message(self.owner, 'no_rules')
            return
        _, credentials = self.store.credential_snapshot(self.owner)
        if not {SCOPES[kind] for kind in kinds} <= set(credentials.get('scopes', [])):
            self.store.listener_message(self.owner, 'missing_permission')
            return
        self.listen(kinds, credentials['access_token'])

    def desired_kinds(self):
        return desired(self.store.rules(self.owner), has_points(self.store, self.owner))

    def listen(self, kinds, token):
        connection = websocket.create_connection(EVENTSUB_URL, timeout=8)
        try:
            session = self.welcome(connection)
            subscriptions = {self.subscribe(kind, session['id'], token): kind for kind in sorted(kinds)}
            self.store.listener_message(self.owner, 'listening')
            connection.settimeout(session['keepalive_timeout_seconds'] + 2)
            while not self.stopping.is_set() and self.store.listener(self.owner)['enabled']:
                if self.desired_kinds() != kinds:
                    return
                message = json.loads(connection.recv())
                metadata, payload = message['metadata'], message['payload']
                message_type = metadata['message_type']
                if message_type == 'session_reconnect':
                    replacement = self.reconnect(payload['session']['reconnect_url'])
                    connection.close(timeout=0)
                    connection = replacement
                elif message_type == 'revocation':
                    self.store.listener_message(self.owner, 'subscription_revoked')
                    return
                elif message_type == 'notification':
                    kind = subscriptions.get(payload['subscription']['id'])
                    if kind and kind == metadata.get('subscription_type') and self.store.listener(self.owner)['enabled']:
                        stamp = datetime.fromisoformat(metadata['message_timestamp']).timestamp()
                        notification = debt_notification(self.owner, kind, metadata['message_id'], payload['event'], stamp)
                        self.store.record_debt_notification(self.owner, notification)
        finally:
            connection.close(timeout=0)

    @staticmethod
    def welcome(connection):
        message = json.loads(connection.recv())
        if message['metadata']['message_type'] != 'session_welcome':
            raise ValueError('Expected Twitch EventSub welcome')
        return message['payload']['session']

    def reconnect(self, url):
        target = urlsplit(url)
        if target.scheme != 'wss' or target.netloc != EVENTSUB_HOST:
            raise ValueError('Unexpected Twitch EventSub reconnect URL')
        replacement = websocket.create_connection(url, timeout=8)
        try:
            session = self.welcome(replacement)
            replacement.settimeout(session['keepalive_timeout_seconds'] + 2)
        except Exception:
            replacement.close(timeout=0)
            raise
        return replacement

    def subscribe(self, kind, session_id, token):
        body = {'type': kind, 'version': '1', 'condition': {'broadcaster_user_id': self.owner},
                'transport': {'method': 'websocket', 'session_id': session_id}}
        request = Request('https://api.twitch.tv/helix/eventsub/subscriptions', json.dumps(body).encode(),
                          {'Client-ID': self.client_id, 'Authorization': 'Bearer ' + token,
                           'Content-Type': 'application/json'})
        with urlopen(request, timeout=8) as response:
            return json.load(response)['data'][0]['id']
