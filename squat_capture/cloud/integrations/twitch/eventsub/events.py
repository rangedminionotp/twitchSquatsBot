"""Signed EventSub receiver, restricted to expected tenant subscriptions."""
import hashlib
import hmac
import json
from datetime import datetime, timezone
from squat_capture.cloud.rewards.rules.debt_rules import DebtEvent, DebtNotification
from squat_capture.cloud.integrations.twitch.renewals.subscription_rules import RESUBSCRIPTION, SUBSCRIPTION, resubscription_key

REDEMPTION = 'channel.channel_points_custom_reward_redemption.add'
GIFT = 'channel.subscription.gift'
CHEER = 'channel.cheer'
SUPPORTED = {REDEMPTION, SUBSCRIPTION, RESUBSCRIPTION, GIFT, CHEER}


def debt_notification(uid, kind, message_id, payload, notified_at=None):
    if payload.get('broadcaster_user_id') != uid:
        raise ValueError('Broadcaster mismatch')
    if kind == REDEMPTION:
        event_id = payload.get('id')
        if not isinstance(event_id, str) or not event_id:
            raise ValueError('Missing redemption ID')
        reward = payload.get('reward', {})
        event = DebtEvent('reward', reward_id=reward.get('id'))
        viewer = payload.get('user_name', 'Viewer')
        redeemed_at = payload.get('redeemed_at')
        timestamp = datetime.fromisoformat(redeemed_at) if redeemed_at else None
        if timestamp and timestamp.utcoffset() is None:
            raise ValueError('Redemption timestamp must include a timezone')
        return DebtNotification('redemption:' + event_id, kind, event,
                                str(viewer)[:100], str(viewer or 'Viewer')[:100],
                                payload.get('user_id'), timestamp.timestamp() if timestamp else None,
                                support_viewer=payload.get('user_name') or payload.get('user_login'),
                                reward_title=reward.get('title'))

    key = kind + ':' + message_id
    if kind == SUBSCRIPTION:
        if type(payload.get('is_gift')) is not bool:
            raise ValueError('Missing gift flag')
        event = DebtEvent('subscription', is_gift=payload['is_gift'])
    elif kind == RESUBSCRIPTION:
        key = resubscription_key(payload)
        event = DebtEvent('subscription')
    elif kind in (GIFT, CHEER):
        quantity = payload.get('total' if kind == GIFT else 'bits')
        if type(quantity) is not int or not 1 <= quantity <= 10000000:
            raise ValueError('Invalid event quantity')
        event = DebtEvent('gift' if kind == GIFT else 'bits', quantity=quantity)
    else:
        raise ValueError('Unsupported event')
    viewer = None if payload.get('is_anonymous') else payload.get('user_name') or payload.get('user_login')
    # A subscribe notification can also precede a resub. Never infer month one from its type.
    months = payload.get('cumulative_months')
    if (event.kind != 'subscription' or event.is_gift or payload.get('is_anonymous')
            or type(months) is not int or not 1 <= months <= 12000):
        months = None
    return DebtNotification(key, kind, event, support_viewer=viewer, support_viewer_id=payload.get('user_id'),
                            subscription_months=months,
                            subscription_tier=payload.get('tier'), notified_at=notified_at,
                            anonymous=bool(payload.get('is_anonymous')))


def handle_event(store, secret, headers, raw, now=None):
    if not secret:
        return 503, b'EventSub not configured'
    mid = headers.get('Twitch-Eventsub-Message-Id', '')
    stamp = headers.get('Twitch-Eventsub-Message-Timestamp', '')
    signature = headers.get('Twitch-Eventsub-Message-Signature', '')
    expected = 'sha256=' + hmac.new(secret.encode(), mid.encode()+stamp.encode()+raw, hashlib.sha256).hexdigest()
    if not mid or len(mid) > 200 or not hmac.compare_digest(signature.encode(), expected.encode()):
        return 403, b'Invalid signature'
    try:
        timestamp = datetime.fromisoformat(stamp.replace('Z','+00:00'))
        age = ((now or datetime.now(timezone.utc)) - timestamp).total_seconds()
        if age < -60 or age > 600:
            return 403, b'Expired message'
        body = json.loads(raw)
        sub = body['subscription']
        uid = sub['condition']['broadcaster_user_id']
        if sub['type'] not in SUPPORTED or sub['version'] != '1' or sub['transport']['method'] != 'webhook':
            raise ValueError('Unsupported subscription')
        store.profile(uid)  # Never enroll a user from an incoming webhook.
        message_type = headers.get('Twitch-Eventsub-Message-Type')
        if message_type not in ('webhook_callback_verification', 'notification', 'revocation'):
            return 400, b'Unsupported lifecycle message'
        if message_type == 'webhook_callback_verification':
            challenge = body['challenge']
            if not isinstance(challenge,str) or len(challenge)>4096:
                raise ValueError('Invalid challenge')
            if not store.accept_subscription(sub, message_type):
                return 400, b'Unexpected subscription'
            return 200, challenge.encode()
        if not store.accept_subscription(sub, message_type):
            return 400, b'Unexpected subscription'
        if message_type == 'notification':
            store.record_debt_notification(uid, debt_notification(uid, sub['type'], mid, body['event'], timestamp.timestamp()))
            return 204, b''
        return 204, b''
    except (ValueError, TypeError, KeyError, AttributeError):
        return 400, b'Invalid event'
