"""Channel-local viewer identities for receipts and rankings."""
import hashlib
import re

from squat_capture.cloud.integrations.twitch.eventsub.events import SUPPORTED

PAGE_SIZE = 25
TWITCH_SOURCES = SUPPORTED | {'manual-prime-sub', 'manual-leaderboard-resub'}


def avatar_key(kind, name, twitch_id):
    """A photo lookup must never change receipt ownership or join people by name."""
    if kind not in TWITCH_SOURCES or (name or '').casefold() in ('anonymous', 'viewer'):
        return None
    if twitch_id:
        return twitch_id if twitch_id.isdecimal() else None
    if name and re.fullmatch(r'[A-Za-z0-9_]{1,25}', name):
        return 'login:' + name.lower()
    return None


def viewer_reference(uid, kind, name, twitch_id):
    """Channel-local filter and avatar seed. Never infer a Twitch account from a tip name."""
    if kind in TWITCH_SOURCES and twitch_id and twitch_id.isdecimal():
        identity = ('twitch', twitch_id)
    elif not name or name.casefold() in ('anonymous', 'viewer'):
        return None
    else:
        # Unlinked receipts can only be grouped by exact name within their source.
        identity = ('unlinked-twitch' if kind in TWITCH_SOURCES else kind, name.casefold())
    return hashlib.sha256('\0'.join((uid, *identity)).encode()).hexdigest()[:24]


def contribution_reference(uid, kind, name, twitch_id):
    ref = viewer_reference(uid, kind, name, twitch_id)
    if not ref and name == 'Anonymous':
        # An aggregate of explicitly anonymous contributions, never a person's profile.
        return hashlib.sha256((uid + '\0anonymous').encode()).hexdigest()[:24]
    return ref


def resolve_profiles(avatars, uid, profiles):
    if avatars and profiles:
        images = avatars(uid, set(profiles))
        for identity, people in profiles.items():
            if identity in images:
                for person in people:
                    person['avatar'] = images[identity]
                    person['twitch'] = True
