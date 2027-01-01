"""Read-only Twitch subscriber badge listener. No message persistence or replies."""
import json
import threading

import requests
import websocket

from squat_capture.cloud.integrations.twitch.eventsub.local_eventsub import EVENTSUB_URL, LocalEventSub
from squat_capture.cloud.integrations.twitch.renewals.renewal_review import observe_badge

KIND = 'channel.chat.message'


class BadgeWorker(LocalEventSub):
    def status(self, value):
        with self.store.connection() as db:
            db.execute("""UPDATE subscription_checks SET badge_status=?
                          WHERE user_id=? AND badge_status!='off'""", (value, self.owner))

    def enabled(self):
        with self.store.connection() as db:
            return bool(db.execute("""SELECT 1 FROM subscription_checks
                                      WHERE user_id=? AND badge_status!='off'""", (self.owner,)).fetchone())

    def call(self, endpoint, token, data):
        response = requests.post('https://api.twitch.tv/helix/'+endpoint,json=data,
                                 headers={'Client-Id':self.client_id,'Authorization':'Bearer '+token},
                                 timeout=6,allow_redirects=False)
        response.raise_for_status()
        return response.json()['data'][0]

    def run(self):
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
        if 'user:read:chat' not in (cred.get('scopes') or []):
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
                if self.stopping.is_set() or not self.enabled():
                    return
                if kind == 'session_reconnect':
                    new = self.reconnect(body['session']['reconnect_url'])
                    sock.close(timeout=0)
                    sock = new
                elif kind == 'revocation':
                    self.status('reconnect')
                    return
                elif kind == 'notification' and body['subscription']['id']==subscription['id']:
                    observe_badge(self.store, uid, body['event'])
        finally:
            sock.close(timeout=0)


class BadgeService:
    def __init__(self, store,tokens,client_id):
        self.args = store,tokens,client_id
        self.workers = {}
        self.stopping = threading.Event()

    def start(self):
        threading.Thread(target=self.run,daemon=True,name='badge-manager').start()

    def run(self):
        while not self.stopping.is_set():
            with self.args[0].connection() as db:
                enabled = {r[0] for r in db.execute("""SELECT user_id FROM subscription_checks WHERE badge_status!='off'""")}
            for uid, worker in list(self.workers.items()):
                if not worker.thread.is_alive():
                    del self.workers[uid]
                elif uid not in enabled:
                    worker.stopping.set()
            for uid in enabled-self.workers.keys():
                worker = self.workers[uid] = BadgeWorker(*self.args,uid)
                worker.start()
            self.stopping.wait(5)
        for worker in self.workers.values():
            worker.stopping.set()

    def stop(self):
        self.stopping.set()
