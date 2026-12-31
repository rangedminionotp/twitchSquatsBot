"""Assemble the private console snapshot after broadcaster authorization."""
from squat_capture.cloud.challenge_types import CHALLENGE_TEMPLATES
from squat_capture.cloud.studio_publication import live_bindings
from squat_capture.cloud.subscriptions import SCOPES, desired


def account_reader(settings, store, rewards, challenges, studio, registration,
                   camera_feed, desktop, streamlabs, donation_workers):
    def account(session, include_overlay, traffic):
        uid = session['user_id']
        try:
            _, credentials = store.credential_snapshot(uid)
            scopes = credentials.get('scopes')
        except ValueError:
            scopes = None
        link = store.overlay_link(uid, settings.origin)
        reward_snapshot = rewards.read(uid)
        rules = reward_snapshot['rules']
        interactions = store.interactions.snapshot(uid)
        design = studio.public(uid)
        bound = any(item['reward_id'] for item in interactions['types'])
        kinds = desired(rules, bound or bool(live_bindings(design['theme'], design['bindings'])))
        preview = {}
        if not link['url'] and include_overlay:
            preview['overlay_preview'] = store.broadcaster_overlay(uid, access=studio.access)
        warning = traffic.notice() if studio.access.is_owner(uid) else None
        return {'user': store.profile(uid, include_completion=True), 'csrf': session['csrf'],
                **({'bandwidth': warning} if warning else {}),
                **({'community_play': True} if settings.community_play and uid==settings.community_owner_id else {}),
                **registration.controls(uid),
                'event_permissions': None if scopes is None else sorted(set(scopes) & set(SCOPES.values())),
                'required_event_permissions': sorted({SCOPES[kind] for kind in kinds}),
                'authorization': store.auth_health(uid),
                'onboarding_pending': store.onboarding_pending(uid),
                'overlay_link': link, **preview,
                'overlay_animation': store.overlay_animation(uid),
                'camera_feed_url': camera_feed.link(uid),
                'camera_publishing': camera_feed.publishing(uid),
                'desktop': desktop.public(uid),
                'studio': {**store.guide_state(uid), **design},
                'plan': {'pro': design['pro'], 'open_beta': design['open_beta']},
                'can_manage_beta': studio.access.is_owner(uid),
                'badges_authorized': 'user:read:chat' in (scopes or []),
                **reward_snapshot, 'queue': store.queue(uid),
                'stage': 'event-subscription-lifecycle', 'event_listener': store.listener(uid),
                'events_available': settings.events_for(uid),
                'challenge': challenges.state(uid),
                'interactions': interactions,
                'challenge_templates': {key: template.public() for key, template in CHALLENGE_TEMPLATES.items()},
                'can_edit_set_target': True,
                'daily_reps': challenges.daily.state(uid),
                'stream': store.stream_summary(uid),
                'streamlabs_connect_available': streamlabs.available,
                'donation_status': donation_workers.status(uid) if donation_workers else {},
                'capture': 'browser_preview'}

    return account
