"""Play policies shared by commands and the authenticated read model."""
from dataclasses import dataclass
from squat_capture.cloud.community import CommunityConflict


@dataclass(frozen=True)
class Reward:
    name: str
    price: int
    change: int = 0
    clip: str = ''


@dataclass(frozen=True)
class Rules:
    daily: int = 30
    limit: int = 20
    cost: int = 25
    target: int = 5
    invite_seconds: int = 120
    cooldown_seconds: int = 15
    opening_energy: int = 25


REWARDS = {
    'add': Reward('Add a squat', 5, 1),
    'feed': Reward('Feed the cat', 3, -1),
    'keys': Reward('Keyboard Warrior', 10, clip='keyboard-warrior'),
}


def require(condition, message):
    if not condition:
        raise CommunityConflict(message)


def adjustment_block(channel, member, change, rules):
    if channel['paused']:
        return 'Play is paused'
    if change > 0 and channel['help_only']:
        return 'Help only'
    if change < 0 and channel['balance'] + change < 0:
        return 'Not enough Play squats'
    if member['added'] + max(change, 0) > rules.limit or member['forgiven'] + max(-change, 0) > rules.limit:
        return 'Round limit reached'
    return ''


def reward_block(channel, member, reward, rules, invite):
    if invite and invite['status'] in ('active','invited'):
        return 'Finish your challenge first'
    reason = adjustment_block(channel, member, reward.change, rules)
    if reason:
        return reason
    if member['coins'] < reward.price:
        return f"Need {reward.price - member['coins']} more"
    return ''


def reflect_block(channel, member, rules):
    if member['reflected']:
        return 'Mirror used this round'
    return adjustment_block(channel, member, rules.target, rules)
