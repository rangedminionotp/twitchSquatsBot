"""Labels shared by receipt recording, recovery and display."""
from squat_capture.cloud.integrations.twitch.eventsub.events import GIFT, CHEER, REDEMPTION
from squat_capture.cloud.integrations.twitch.renewals.subscription_rules import SUBSCRIPTION, RESUBSCRIPTION

LABELS = {
    'manual-adjustment': 'Balance adjustment',
    SUBSCRIPTION: 'Subscription', RESUBSCRIPTION: 'Resub', GIFT: 'Gift subs', CHEER: 'Bits',
    REDEMPTION: 'Channel Points', 'manual-prime-sub': 'Prime sub · Manual',
    'manual-leaderboard-resub': 'Resub · Manual', 'streamlabs': 'Streamlabs tip',
    'streamelements': 'StreamElements tip',
}
