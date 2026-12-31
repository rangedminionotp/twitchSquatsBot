"""Cloud configuration from the deployment environment."""
import os
from dataclasses import dataclass, field
from urllib.parse import urlsplit

from squat_capture.cloud.bandwidth import parse_guard


@dataclass(frozen=True)
class Settings:
    origin: str
    client_id: str
    client_secret: str
    encryption_key: str
    database: str
    port: int = 8090
    development: bool = False
    eventsub_secret: str = ''
    enable_events: bool = False
    allowed_users: str = ''
    community_owner_id: str = ''
    community_timezone: str = 'America/Los_Angeles'
    local_eventsub: bool = False
    public_registration: bool = False
    streamlabs_client_id: str = ''
    streamlabs_client_secret: str = field(default='', repr=False)
    open_beta: bool = False
    public_download_mb: int = 0
    bandwidth_guard: str = '0'
    viewer_share_board: bool = False
    viewer_tip_url: str = ''
    community_play: bool = False
    viewer_share_rules: bool = False

    @property
    def events_available(self):
        return self.enable_events or self.local_eventsub

    def events_for(self, uid):
        return self.enable_events or (self.local_eventsub and uid == self.community_owner_id)

    def __post_init__(self):
        parse_guard(self.bandwidth_guard)
        if self.community_play and not (self.development and self.community_owner_id):
            raise ValueError('Play requires an isolated local community')
        if not 0 <= self.public_download_mb <= (2**63 - 1) // 1_000_000:
            raise ValueError('CLOUD_PUBLIC_DOWNLOAD_MB must be a non-negative monthly budget')
        url = urlsplit(self.origin)
        if not url.hostname or url.username or url.password or url.path or url.query or url.fragment:
            raise ValueError('CLOUD_ORIGIN must be an origin without a trailing slash or path')
        if self.development:
            if url.scheme != 'http' or url.hostname not in ('127.0.0.1', 'localhost'):
                raise ValueError('Development mode requires an HTTP loopback origin')
        elif url.scheme != 'https':
            raise ValueError('HTTPS is required outside development mode')
        if not self.client_id or not self.client_secret or not self.encryption_key:
            raise ValueError('Cloud Twitch client ID, client secret and encryption key are required')
        if self.eventsub_secret and (not self.eventsub_secret.isascii() or not 32 <= len(self.eventsub_secret) <= 100):
            raise ValueError('EventSub secret must be 32-100 ASCII characters')
        if self.community_owner_id and not self.community_owner_id.isdecimal():
            raise ValueError('CLOUD_COMMUNITY_OWNER_ID must be a numeric Twitch user ID')
        if self.public_registration and not (self.community_owner_id and
                self.community_owner_id in self.broadcaster_ids):
            raise ValueError('Public registration requires an allowlisted community owner')
        if self.enable_events and (self.development or url.scheme != 'https' or url.port not in (None, 443) or not self.eventsub_secret):
            raise ValueError('Live EventSub requires HTTPS on port 443 and CLOUD_EVENTSUB_SECRET')
        if self.local_eventsub and (not self.development or not self.community_owner_id):
            raise ValueError('Local EventSub requires loopback development and a configured channel owner')

    @property
    def broadcaster_ids(self):
        return {value.strip() for value in self.allowed_users.split(',') if value.strip()}

    @classmethod
    def from_environment(cls):
        return cls(os.environ.get('CLOUD_ORIGIN', ''), os.environ.get('CLOUD_TWITCH_CLIENT_ID', ''),
                   os.environ.get('CLOUD_TWITCH_CLIENT_SECRET', ''), os.environ.get('CLOUD_ENCRYPTION_KEY', ''),
                   os.environ.get('CLOUD_DATABASE', '.cloud-data/cloud.sqlite3'),
                   int(os.environ.get('CLOUD_PORT', '8090')), os.environ.get('CLOUD_DEV') == '1',
                   os.environ.get('CLOUD_EVENTSUB_SECRET', ''), os.environ.get('CLOUD_ENABLE_EVENTS') == '1',
                   os.environ.get('CLOUD_ALLOWED_USERS',''), os.environ.get('CLOUD_COMMUNITY_OWNER_ID',''),
                   os.environ.get('CLOUD_COMMUNITY_TIMEZONE','America/Los_Angeles'),
                   os.environ.get('CLOUD_LOCAL_EVENTSUB') == '1',
                   os.environ.get('CLOUD_PUBLIC_REGISTRATION') == '1',
                   streamlabs_client_id=os.environ.get('CLOUD_STREAMLABS_CLIENT_ID', '').strip(),
                   streamlabs_client_secret=os.environ.get('CLOUD_STREAMLABS_CLIENT_SECRET', '').strip(),
                   viewer_share_rules=os.environ.get('CLOUD_VIEWER_SHARE_RULES') == '1',
                   viewer_share_board=os.environ.get('CLOUD_VIEWER_SHARE_BOARD') == '1',
                   viewer_tip_url=os.environ.get('CLOUD_VIEWER_TIP_URL', '').strip(),
                   open_beta=os.environ.get('CLOUD_OPEN_BETA') == '1',
                   public_download_mb=int(os.environ.get('CLOUD_PUBLIC_DOWNLOAD_MB', '0')),
                   bandwidth_guard=os.environ.get('CLOUD_BANDWIDTH_GUARD', '0'))
