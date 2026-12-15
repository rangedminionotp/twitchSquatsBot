"""Optional broadcaster-owned Twitch chat. No chat logs and no counter writes."""
import json
import threading
import time

import requests
import websocket

from squat_capture.cloud.local_eventsub import EVENTSUB_URL, LocalEventSub
from squat_capture.cloud.rep_rules import ChallengeConflict

SCOPES = ('user:read:chat', 'user:write:chat')
KIND = 'channel.chat.message'
COMMANDS = ('!squats','!today','!top','!challenges','!exerfries')


def toggle(store, uid, enabled):
    if type(enabled) is not bool:
        raise ValueError()
    if enabled and not set(SCOPES).issubset(store.credential_snapshot(uid)[1].get('scopes') or []):
        raise ChallengeConflict('Authorize Twitch chat first.')
    with store.connection() as db:
        db.execute("""INSERT INTO studio(user_id,chat,chat_status) VALUES(?,?,?)
            ON CONFLICT(user_id) DO UPDATE SET chat=excluded.chat,chat_status=excluded.chat_status""",
                   (uid, enabled, 'connecting' if enabled else 'off'))
    return {'enabled':enabled}


def answer(store, uid, event):
    if (event.get('broadcaster_user_id') != uid or event.get('chatter_user_id') == uid
            or event.get('source_broadcaster_user_id') not in (None,uid)):
        return
    text = event.get('message',{}).get('text','').strip().lower()
    if text not in COMMANDS:
        return
    if text == '!exerfries':
        return 'Exerfries · ' + ' · '.join(COMMANDS[:-1])
    if text == '!squats':
        user = store.profile(uid)
        return f"Squats owed · {user['owed']} | All-time completed · {user['lifetime']}"
    if text == '!challenges':
        pending = store.interactions.snapshot(uid)['queue']
        return 'Next challenge · ' + pending[0]['title'] if pending else 'No challenges waiting.'
    overlay = store.broadcaster_overlay(uid)
    if text == '!today':
        return f"Completed today · {overlay['completed_periods']['today']} squats"
    leaders = overlay['supporter_periods']['monthly']
    return 'This month · ' + (' · '.join(f"{p['viewer']} +{p['added']}" for p in leaders) or 'No supporters yet.')


class ChatWorker(LocalEventSub):
    def status(self, value):
        with self.store.connection() as db:
            db.execute('UPDATE studio SET chat_status=? WHERE user_id=? AND chat=1',(value,self.owner))

    def enabled(self):
        with self.store.connection() as db:
            return db.execute('SELECT 1 FROM studio WHERE user_id=? AND chat=1',(self.owner,)).fetchone()

    def call(self, endpoint, token, data):
        response = requests.post('https://api.twitch.tv/helix/'+endpoint,json=data,
                                 headers={'Client-Id':self.client_id,'Authorization':'Bearer '+token},
                                 timeout=6,allow_redirects=False)
        response.raise_for_status()
        return response.json()['data'][0]

    def run(self):
        self.seen = {}
        self.next_message = 0
        while not self.stopping.is_set() and self.enabled():
            try:
                self.tick()
            except Exception:
                self.status('retrying')
            self.stopping.wait(12)

    def tick(self):
        uid = self.owner
        if self.tokens.check(uid) != 'connected':
            self.status('check authorization')
            return
        _, cred = self.store.credential_snapshot(uid)
        if not set(SCOPES).issubset(cred.get('scopes') or []):
            self.status('reconnect')
            return
        token = cred['access_token']
        sock = websocket.create_connection(EVENTSUB_URL, timeout=8)
        try:
            session = self.welcome(sock)
            subscription = self.call('eventsub/subscriptions',token,{
                'type':KIND,'version':'1','condition':{'user_id':uid,'broadcaster_user_id':uid},
                'transport':{'method':'websocket','session_id':session['id']}})
            sock.settimeout(session['keepalive_timeout_seconds']+3)
            self.status('listening')
            while not self.stopping.is_set():
                msg = json.loads(sock.recv())
                kind, body = msg['metadata']['message_type'], msg['payload']
                if not self.enabled() or self.stopping.is_set():
                    return
                if kind == 'session_reconnect':
                    new = self.reconnect(body['session']['reconnect_url'])
                    sock.close(timeout=0)
                    sock = new
                elif kind == 'revocation':
                    self.status('reconnect')
                    return
                elif kind == 'notification' and body['subscription']['id']==subscription['id']:
                    self.respond(body['event'])
        finally:
            sock.close(timeout=0)

    def respond(self, event):
        now = time.monotonic()
        mid = event.get('message_id')
        if not mid or now < self.next_message or mid in self.seen:
            return
        text = answer(self.store,self.owner,event)
        if not text:
            return
        self.seen = {key:t for key,t in self.seen.items() if now-t<600}
        self.seen[mid] = now
        self.next_message = now + 10
        _, cred = self.store.credential_snapshot(self.owner)
        if self.enabled() and not self.stopping.is_set():
            result = self.call('chat/messages', cred['access_token'], {
                'broadcaster_id':self.owner,'sender_id':self.owner,'message':text[:480]})
            self.status('listening' if result.get('is_sent') else 'message dropped')


class ChatService:
    def __init__(self, store,tokens,client_id):
        self.args = store,tokens,client_id
        self.workers = {}
        self.stopping = threading.Event()

    def start(self):
        threading.Thread(target=self.run,daemon=True,name='chat-manager').start()

    def run(self):
        while not self.stopping.is_set():
            with self.args[0].connection() as db:
                enabled = {r[0] for r in db.execute('SELECT user_id FROM studio WHERE chat=1')}
            for uid, worker in list(self.workers.items()):
                if not worker.thread.is_alive():
                    del self.workers[uid]
                elif uid not in enabled:
                    worker.stopping.set()
            for uid in enabled-self.workers.keys():
                worker = self.workers[uid] = ChatWorker(*self.args,uid)
                worker.start()
            self.stopping.wait(5)
        for worker in self.workers.values():
            worker.stopping.set()

    def stop(self):
        self.stopping.set()
