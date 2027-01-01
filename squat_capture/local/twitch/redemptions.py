"""Route local support and reward events independently of the Twitch transport."""
import re


def match_reward(payload, config, login, target_id, target_title):
    event = payload.get("event", {})
    broadcaster_login = (event.get("broadcaster_user_login") or "").lower()
    reward = event.get("reward", {})
    reward_title = reward.get("title")
    reward_id = reward.get("id")

    configured_login = config.get("broadcaster_login") or login
    configured_reward_id = config.get("target_reward_id") or target_id
    configured_reward_title = config.get("target_reward_title") or target_title
    if not configured_reward_id and not configured_reward_title:
        return None
    if configured_login and broadcaster_login != configured_login.lower():
        return None

    if configured_reward_id and reward_id != configured_reward_id:
        return None

    if not configured_reward_id and configured_reward_title and reward_title != configured_reward_title:
        return None

    return {
        "redeemed": True,
        "event_type": payload.get("subscription", {}).get("type"),
        "broadcaster_login": broadcaster_login,
        "user_login": event.get("user_login"),
        "user_name": event.get("user_name"),
        "reward_title": reward_title,
        "reward_id": reward_id,
        "redeemed_at": event.get("redeemed_at"),
        "user_input": event.get("user_input"),
    }


def handle_notification(payload, support, match_reward, config, counters, overlay, default_target):
    if support.twitch(payload):
        return
    if payload.get('subscription', {}).get('type') != 'channel.channel_points_custom_reward_redemption.add':
        return
    matched = match_reward(payload)
    if not matched:
        return
    event = payload.get('event', {})
    if not event.get('id') or event.get('status') == 'canceled':
        return
    amount = re.search(r'\d+', matched.get('reward_title') or '')
    target = int(amount.group()) if amount else default_target
    viewer = matched.get('user_name') or matched.get('user_login') or 'Viewer'
    user_id = event.get('user_id')
    contribution = {'viewer': viewer}
    if isinstance(user_id, str) and user_id.isascii() and user_id.isdecimal():
        contribution['viewer_key'] = f'twitch:{user_id}'
    limit = config.get('stream_challenge_limit', '0')
    counters.enqueue(
        str(event.get('broadcaster_user_id', '')) + ':' + event['id'],
        viewer, matched.get('reward_title') or 'Squats', target,
        contribution=contribution,
        stream_limit=int(limit) if str(limit).isascii() and str(limit).isdecimal() else 0,
    )
    overlay.publish(counters.snapshot())


def summarize_redemption(payload):
    event = payload.get("event", {})
    reward = event.get("reward", {})
    return {
        "event_type": payload.get("subscription", {}).get("type"),
        "broadcaster_login": event.get("broadcaster_user_login"),
        "user_login": event.get("user_login"),
        "user_name": event.get("user_name"),
        "reward_title": reward.get("title"),
        "reward_id": reward.get("id"),
        "redeemed_at": event.get("redeemed_at"),
        "user_input": event.get("user_input"),
    }
