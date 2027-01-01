"""Link a Streamlabs tip feed to an existing broadcaster session."""
from hashlib import sha256
from urllib.parse import urlencode

import requests

from squat_capture.cloud.auth.token_hash import digest


API = 'https://streamlabs.com/api/v2.0'
CALLBACK = '/auth/streamlabs/callback'


class ChannelMismatch(ValueError):
    """Never bind a socket using a display name."""


def verify_channel(profile, uid):
    twitch = profile.get('twitch') if isinstance(profile, dict) else None
    if not isinstance(twitch, dict):
        raise ChannelMismatch
    channel_id = twitch.get('id') or twitch.get('user_id')
    if not str(channel_id).isdecimal() or str(channel_id) != str(uid):
        raise ChannelMismatch


class StreamlabsConnection:
    def __init__(self, settings, donations):
        self.client_id = settings.streamlabs_client_id
        self.secret = settings.streamlabs_client_secret
        self.callback = settings.origin + CALLBACK
        self.donations = donations
        self.available = bool(self.client_id and self.secret)

    def register(self, actions):
        actions.add('/api/donations/streamlabs/connect', self.start)
        actions.command('/api/donations/disconnect', self.donations.disconnect, fields=('source',))

    @staticmethod
    def _binding(session_token, revision):
        # A logout, account switch, disconnect or concurrent edit invalidates the link.
        return 'streamlabs:' + session_token + ':' + sha256(revision or b'').hexdigest()

    def start(self, session, _body, session_token):
        if not self.available:
            return 503, {'error': 'Streamlabs authorization is unavailable.'}, False
        revision, _ = self.donations.read(session['user_id'], 'streamlabs')
        state, _ = self.donations.store.start_oauth(
            'streamlabs', session_binding=self._binding(session_token, revision))
        url = API + '/authorize?' + urlencode({
            'response_type': 'code', 'client_id': self.client_id,
            'redirect_uri': self.callback, 'scope': 'socket.token', 'state': state,
        })
        return 200, {'url': url}, False

    def _socket_token(self, code, uid):
        # Keep the access and refresh tokens out of storage and browser responses.
        response = requests.post(API + '/token', data={
            'grant_type': 'authorization_code', 'client_id': self.client_id,
            'client_secret': self.secret, 'redirect_uri': self.callback, 'code': code,
        }, timeout=6, allow_redirects=False)
        if response.status_code != 200:
            raise ValueError('Streamlabs exchange failed')
        access = response.json()['access_token']
        if not isinstance(access, str) or not access:
            raise ValueError('Missing access token')
        headers = {'Authorization': 'Bearer ' + access, 'Accept': 'application/json'}
        profile = requests.get(API + '/user', headers=headers, timeout=6, allow_redirects=False)
        if profile.status_code != 200:
            raise ValueError('Streamlabs identity unavailable')
        verify_channel(profile.json(), uid)
        response = requests.get(API + '/socket/token', headers=headers, timeout=6, allow_redirects=False)
        if response.status_code != 200:
            raise ValueError('Streamlabs socket unavailable')
        token = response.json()['socket_token']
        if not isinstance(token, str) or not token.strip() or len(token) > 8192:
            raise ValueError('Invalid socket token')
        return token

    def finish(self, session_token, query):
        store = self.donations.store
        session = store.session(session_token)
        if not session or session['role'] != 'admin':
            return '/?session=expired'
        result = 'invalid'
        uid = session['user_id']
        revision, _ = self.donations.read(uid, 'streamlabs')
        states = query.get('state', [])
        if self.available and len(states) == 1 and store.consume_oauth(
                states[0], self._binding(session_token, revision), streamlabs=True):
            codes = query.get('code', [])
            if 'error' in query:
                result = 'cancelled' if query['error'] == ['access_denied'] else 'failed'
            elif len(codes) == 1 and codes[0]:
                try:
                    token = self._socket_token(codes[0], uid)
                    if self.donations.connect_streamlabs(uid, token, revision, digest(session_token)):
                        result = 'linked'
                except ChannelMismatch:
                    result = 'mismatch'
                except (requests.RequestException, ValueError, KeyError, TypeError):
                    # Do not forward provider messages, credentials or callback parameters.
                    result = 'failed'
        return '/dashboard/settings/donations?streamlabs=' + result
