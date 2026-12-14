"""Read-only, tenant-bound Helix data. No browser-supplied broadcaster IDs."""
import threading
from urllib.error import HTTPError
from urllib.parse import urlencode, urlsplit
from squat_capture.cloud.oauth import json_request


class RewardError(ValueError):
    """Public failure code and message, without any upstream response body."""
    def __init__(self, status, code, message):
        super().__init__(message)
        self.status, self.code = status, code


class TwitchData:
    def __init__(self, store, tokens, client_id):
        self.store, self.tokens, self.client_id = store, tokens, client_id
        self.stopping = threading.Event()
        self.thread = None
        self._profile_checks = 0

    def get(self, uid, endpoint, query, scope=None):
        state = self.tokens.check(uid)
        if state == 'reconnect_required':
            raise RewardError(403, 'reconnect', 'Reconnect Twitch to reload your channel rewards.')
        if state != 'connected':
            raise RewardError(503, 'unavailable', 'Twitch authorization could not be verified. Try again shortly.')
        _, credentials = self.store.credential_snapshot(uid)
        if scope and scope not in (credentials.get('scopes') or []):
            raise RewardError(403, 'authorize', 'Authorize Twitch to load your channel rewards.')
        return self._helix(endpoint, query, credentials['access_token'])

    def _helix(self, endpoint, query, access_token, *, timeout=15):
        return json_request('https://api.twitch.tv/helix/'+endpoint+'?'+urlencode(query),
                            headers={'Client-ID':self.client_id,'Authorization':'Bearer '+access_token},
                            timeout=timeout)

    def refresh_avatar(self, uid, *, login_token=None):
        """Reuse the freshly validated OAuth token on login. Retry misses during polling."""
        try:
            if login_token:
                response = self._helix('users', {'id':uid}, login_token, timeout=2)
            else:
                response = self.get(uid, 'users', {'id':uid})
            for user in response['data']:
                avatar = user.get('profile_image_url')
                if user.get('id') == uid and isinstance(avatar, str):
                    url = urlsplit(avatar)
                    if url.scheme == 'https' and url.netloc == 'static-cdn.jtvnw.net':
                        self.store.set_avatar(uid, avatar)
                        return
        except Exception:
            # A profile outage must not prevent login or clear the cached image.
            return

    def rewards(self, uid):
        try:
            rows = self.get(uid,'channel_points/custom_rewards',{'broadcaster_id':uid},'channel:read:redemptions')['data']
        except HTTPError as error:
            if error.code == 401:
                raise RewardError(403, 'reconnect', 'Reconnect Twitch to renew reward access.') from None
            if error.code == 403:
                raise RewardError(403, 'ineligible', 'Check Channel Points eligibility in your Twitch Creator Dashboard.') from None
            if error.code == 429:
                raise RewardError(429, 'limited', 'Twitch is limiting requests. Wait a minute and retry.') from None
            raise
        return [{'id':r['id'],'title':r['title'],'cost':r['cost'],'enabled':r['is_enabled']} for r in rows]

    def tick(self):
        self._profile_checks = (self._profile_checks + 1) % 15
        for uid in self.store.credential_users():
            if self.stopping.is_set():
                return
            if self._profile_checks == 1 or not self.store.profile(uid)['avatar_url']:
                self.refresh_avatar(uid)
            try:
                rows = self.get(uid,'streams',{'user_id':uid})['data']
                self.store.observe_stream(uid,rows[0] if rows else None)
            except Exception:
                self.store.stream_unavailable(uid)

    def start(self):
        def run():
            while not self.stopping.is_set():
                try:
                    self.tick()
                except Exception:
                    pass
                self.stopping.wait(60)
        self.thread=threading.Thread(target=run,daemon=True,name='cloud-stream-state')
        self.thread.start()

    def stop(self):
        self.stopping.set()
        if self.thread:
            self.thread.join(timeout=2)
