"""Read-only, tenant-bound Helix data. No browser-supplied broadcaster IDs."""
import threading
from time import monotonic
from urllib.error import HTTPError
from urllib.parse import urlencode, urlsplit
from squat_capture.cloud.auth.oauth import json_request


def profile_image(user):
    value = user.get('profile_image_url')
    if isinstance(value, str):
        url = urlsplit(value)
        if url.scheme == 'https' and url.netloc == 'static-cdn.jtvnw.net':
            return value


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
        self._avatars = {}
        self._avatar_lock = threading.Lock()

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
                avatar = profile_image(user)
                if user.get('id') == uid and avatar:
                    self.store.set_avatar(uid, avatar)
                    return
        except Exception:
            # A profile outage must not prevent login or clear the cached image.
            return

    def viewer_avatars(self, uid, keys):
        """Batch ID and exact login lookups. Keep numeric logins distinct from IDs."""
        now = monotonic()
        with self._avatar_lock:
            cached = {key: self._avatars[key][1] for key in keys
                      if key in self._avatars and self._avatars[key][0] > now}
        missing = keys - cached.keys()
        found = {key: url for key, url in cached.items() if url}
        if not missing:
            return found
        try:
            if self.store.auth_health(uid)['state'] != 'connected':
                return found
            _, credentials = self.store.credential_snapshot(uid)
            query = [('login', key[6:]) if key.startswith('login:') else ('id', key)
                     for key in sorted(missing)]
            data = self._helix('users', query, credentials['access_token'], timeout=2)
            for user in data['data']:
                if image := profile_image(user):
                    for key in (user.get('id'), 'login:' + (user.get('login') or '').lower()):
                        if key in missing:
                            found[key] = image
        except Exception:
            # Keep the activity list usable if the Twitch profile service is unavailable.
            return found
        with self._avatar_lock:
            if len(self._avatars) + len(missing) > 2048:
                self._avatars.clear()
            for key in missing:
                self._avatars[key] = (now + (900 if key in found else 60), found.get(key))
        return found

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
