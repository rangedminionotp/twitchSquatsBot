"""Identity and matching rules for Twitch subscription notifications."""

SUBSCRIPTION = 'channel.subscribe'
RESUBSCRIPTION = 'channel.subscription.message'
SUBSCRIPTION_PAIR_WINDOW_SECONDS = 600


def resubscription_key(payload):
    viewer = payload.get('user_id')
    months = payload.get('cumulative_months')
    tier = payload.get('tier')
    if (not isinstance(viewer, str) or not viewer.isdecimal()
            or type(months) is not int or not 1 <= months <= 12000
            or tier not in ('1000', '2000', '3000')):
        raise ValueError('Invalid resubscription identity')
    return f'{RESUBSCRIPTION}:{viewer}:{months}:{tier}'


def counterpart_kind(kind):
    return {SUBSCRIPTION: RESUBSCRIPTION, RESUBSCRIPTION: SUBSCRIPTION}.get(kind)
