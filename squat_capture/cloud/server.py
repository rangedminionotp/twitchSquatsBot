"""Cloud composition root and backwards-compatible startup entry point."""
from functools import partial
from http.server import ThreadingHTTPServer  # Existing callers import this here.

from squat_capture.cloud.oauth import TwitchOAuth
from squat_capture.cloud.store import Store
from squat_capture.cloud.events import handle_event
from squat_capture.cloud.tokens import TokenService
from squat_capture.cloud.subscriptions import EventSubAPI, SubscriptionService
from squat_capture.cloud.challenges import Challenges
from squat_capture.cloud.twitch_data import TwitchData
from squat_capture.cloud.donations import Donations, DonationWorkers
from squat_capture.cloud.streamlabs_oauth import StreamlabsConnection
from squat_capture.cloud.http_safety import BoundedHTTPServer
from squat_capture.cloud.community import Community
from squat_capture.cloud.http_handler import build_handler
from squat_capture.cloud.actions import ActionRegistry
from squat_capture.cloud.core_actions import action_error, register_core_actions
from squat_capture.cloud.read_routes import read_routes
from squat_capture.cloud.registration import Registration, RegistrationDenied
from squat_capture.cloud.settings import Settings
from squat_capture.cloud.local_eventsub import LocalEventSub
from squat_capture.cloud.overlay_previews import OverlayPreviews
from squat_capture.cloud.camera_feed import CloudCameraFeed
from squat_capture.cloud.desktop import Desktop
from squat_capture.cloud.plans import Plans
from squat_capture.cloud.chat import ChatService, toggle
from squat_capture.control_panel import REACT_ENTRY

# Register feature modules here. Each receives the route registry and shared
# services from the composition root.
FEATURES = ()


def make_handler(settings, store, oauth, token_service=None, twitch_data=None, donation_workers=None,
                 community=None, *, features=(), plans=None):
    challenges = Challenges(store)
    donations = donation_workers.repository if donation_workers else Donations(store)
    community = community or Community(store, settings.community_owner_id, settings.community_timezone)
    actions = ActionRegistry()
    desktop = Desktop(store, challenges)
    desktop.register(actions)
    plans = plans or Plans(store,settings)
    plans.register(actions)
    store.studio.register(actions)
    actions.command('/api/studio/chat',partial(toggle,store),fields=('enabled',))
    actions.command('/api/interactions/remove',store.interactions.remove,fields=('kind',))
    streamlabs = StreamlabsConnection(settings, donations)
    streamlabs.register(actions)
    registration = Registration(settings, store)
    actions.command('/api/registration', registration.update, fields=('enabled',),
                    on_error=lambda exc: (403, {'error': 'Owner access required'})
                    if isinstance(exc, RegistrationDenied) else None)
    camera_feed = CloudCameraFeed(store, settings.origin)
    overlay_previews = OverlayPreviews(store.overlay_hash, notify=store.overlay_updates.notify)
    camera_feed.register(actions)
    actions.command('/api/overlay/preview', overlay_previews.publish, fields=('animation',))
    actions.command('/api/interactions/bind', store.interactions.bind, fields=('kind', 'reward_id'))
    actions.command('/api/interactions/complete', store.interactions.complete, fields=('item_id',))
    actions.command('/api/interactions/start', store.interactions.start, fields=('item_id', 'seconds'))
    actions.command('/api/interactions/create', store.interactions.create, fields=('request_id', 'title', 'completion', 'target'))
    actions.command('/api/interactions/progress', store.interactions.progress, fields=('item_id', 'count'))
    register_core_actions(actions, settings, store, challenges, donations, community)
    for register in features:
        register(actions, store.credit_owed_once)
    reads = read_routes(settings, store, oauth, token_service, twitch_data, donation_workers,
                        community, challenges, donations, lambda: REACT_ENTRY, camera_feed, overlay_previews, registration,
                        streamlabs, desktop, plans)
    return build_handler(settings, store.session, reads, actions,
                         partial(handle_event, store, settings.eventsub_secret), action_error, camera_feed, desktop)


def main(*, bind_host='127.0.0.1'):
    settings = Settings.from_environment()
    store = Store(settings.database, settings.encryption_key)
    oauth = TwitchOAuth(settings.client_id, settings.client_secret, settings.origin + '/auth/callback')
    tokens = TokenService(store, oauth)
    twitch_data = TwitchData(store,tokens,settings.client_id)
    donation_workers = DonationWorkers(Donations(store))
    plans = Plans(store,settings)
    handler = make_handler(settings, store, oauth, tokens, twitch_data, donation_workers, features=FEATURES, plans=plans)
    server = BoundedHTTPServer((bind_host, settings.port), handler)
    subscriptions = SubscriptionService(store, tokens, EventSubAPI(settings.client_id, settings.client_secret),
                                       settings.origin + '/eventsub', settings.eventsub_secret) if settings.enable_events else None
    if settings.local_eventsub:
        subscriptions = LocalEventSub(store, tokens, settings.client_id, settings.community_owner_id)
    tokens.start()
    plans.start()
    chat = ChatService(store,tokens,settings.client_id)
    chat.start()
    twitch_data.start()
    donation_workers.start()
    if subscriptions:
        subscriptions.start()
    print('Cloud prototype: identity, rules, event receiver and persistent queue. Not a public release.')
    print(f'Listening on {bind_host}:{settings.port}. Live events configured: {settings.events_available}. Camera preview: /camera.')
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        chat.stop()
        plans.stop()
        donation_workers.stop()
        twitch_data.stop()
        if subscriptions:
            subscriptions.stop()
        tokens.stop()
        server.server_close()
