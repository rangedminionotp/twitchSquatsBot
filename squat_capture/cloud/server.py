"""Cloud composition root and backwards-compatible startup entry point."""
from functools import partial
from http.server import ThreadingHTTPServer  # Existing callers import this here.

from squat_capture.cloud.web.traffic.bandwidth import BandwidthGuard, EMERGENCY
from squat_capture.cloud.auth.oauth import TwitchOAuth
from squat_capture.cloud.integrations.twitch.renewals.renewal_review import RenewalReview
from squat_capture.cloud.integrations.twitch.renewals.badge_reader import BadgeService
from squat_capture.cloud.store import Store
from squat_capture.cloud.rewards.settlement.seasonal import Seasonal
from squat_capture.cloud.live.capture.desktop import Desktop
from squat_capture.cloud.reports.recap.stream_recap import stream_recap
from squat_capture.cloud.reports.recap.year_in_review import year_in_review
from squat_capture.cloud.reports.activity.activity_queries import ActivityQueries
from squat_capture.cloud.reports.leaderboard.leaderboard_repository import LeaderboardRepository
from squat_capture.cloud.rewards.rules.reward_repository import RewardRepository
from squat_capture.cloud.rewards.rules.reward_rates import RewardSettings
from squat_capture.cloud.reports.leaderboard.leaderboard import leaderboard
from squat_capture.cloud.reports.activity.activity import ActivityHistory
from squat_capture.cloud.integrations.twitch.eventsub.events import handle_event
from squat_capture.cloud.auth.tokens import TokenService
from squat_capture.cloud.integrations.twitch.eventsub.subscriptions import EventSubAPI, SubscriptionService
from squat_capture.cloud.integrations.twitch.renewals.subscription_monitor import SubscriptionMonitor
from squat_capture.cloud.live.challenges.challenges import Challenges
from squat_capture.cloud.integrations.twitch.twitch_data import TwitchData
from squat_capture.cloud.integrations.donations.donations import Donations
from squat_capture.cloud.integrations.donations.donation_workers import DonationWorkers
from squat_capture.cloud.integrations.donations.streamlabs_oauth import StreamlabsConnection
from squat_capture.cloud.web.transport.http_safety import BoundedHTTPServer
from squat_capture.cloud.live.viewer.community import Community
from squat_capture.cloud.web.transport.http_handler import build_handler
from squat_capture.cloud.web.routes.actions import ActionRegistry
from squat_capture.cloud.web.routes.core_actions import action_error, register_core_actions
from squat_capture.cloud.accounts.account_snapshot import account_reader
from squat_capture.cloud.web.routes.public_board_routes import leaderboard_reader
from squat_capture.cloud.overlay.live.overlay_stream import OverlayReader
from squat_capture.cloud.web.routes.read_routes import read_routes
from squat_capture.cloud.accounts.registration import Registration, RegistrationDenied
from squat_capture.cloud.settings import Settings
from squat_capture.cloud.integrations.twitch.eventsub.local_eventsub import LocalEventSub
from squat_capture.cloud.overlay.studio.overlay_previews import OverlayPreviews
from squat_capture.cloud.overlay.studio.studio_publication import Publications
from squat_capture.cloud.overlay.studio.overlay_studio import OverlayStudio, ProAccess
from squat_capture.cloud.live.capture.camera_feed import CloudCameraFeed
from squat_capture.shared.web.control_panel import REACT_ENTRY

# Register feature modules here. Each receives the route registry and shared
# services from the composition root.
FEATURES = ()


def make_handler(settings, store, oauth, token_service=None, twitch_data=None, donation_workers=None,
                 community=None, *, features=(), traffic=None):
    challenges = Challenges(store)
    donations = donation_workers.repository if donation_workers else Donations(store)
    community = community or Community(store, settings.community_owner_id, settings.community_timezone)
    actions = ActionRegistry()
    studio = OverlayStudio(store.connection, store.overlays,
                           access=ProAccess(settings.community_owner_id, settings.open_beta))
    actions.command('/api/studio/open-beta', studio.set_beta, fields=('enabled',),
                    on_error=lambda exc: (403, {'error': 'Owner access required'})
                    if isinstance(exc, PermissionError) else None)
    actions.command('/api/studio/theme', studio.save, fields=('theme',))
    def studio_rewards(uid):
        if not settings.events_for(uid) or not twitch_data:
            raise ValueError()
        return twitch_data.rewards(uid)

    Publications(studio, studio_rewards).register(actions)
    RenewalReview(store).register(actions)
    desktop = Desktop(store, challenges)
    desktop.register(actions)
    actions.command('/api/studio/recap', partial(stream_recap, store.connection), fields=('stream_id',))
    rewards = RewardSettings(RewardRepository(store.connection, donations))
    boards = LeaderboardRepository(store.connection)
    streamlabs = StreamlabsConnection(settings, donations)
    streamlabs.register(actions)
    actions.command('/api/studio/guide', store.guide, fields=('action',))
    avatars = getattr(twitch_data, 'viewer_avatars', None)
    actions.command('/api/studio/history', partial(year_in_review, store.connection, avatars=avatars), fields=('year',))
    actions.command('/api/studio/leaderboard', partial(leaderboard, boards, avatars=avatars),
                    accepts=lambda payload: payload.keys() - {'category', 'timezone'} == {'metric', 'period', 'search', 'offset'})
    actions.command('/api/studio/leaderboard/share', boards.share_link, fields=('action',))
    actions.command('/api/studio/activity', ActivityHistory(ActivityQueries(store.connection), avatars).page,
                    accepts=lambda payload: payload.keys() - {'day', 'week', 'viewer_ref', 'calendar_year', 'year', 'offset',
                                                              'start', 'end', 'timezone'} ==
                    {'month', 'viewer', 'filter_by', 'before'})
    registration = Registration(settings, store)
    actions.command('/api/registration', registration.update, fields=('enabled',),
                    on_error=lambda exc: (403, {'error': 'Owner access required'})
                    if isinstance(exc, RegistrationDenied) else None)
    camera_feed = CloudCameraFeed(store, settings.origin)
    overlay_previews = OverlayPreviews(store.overlay_hash, rules=store.rules, rewards=rewards.read,
                                       notify=store.overlay_updates.notify)
    camera_feed.register(actions)
    actions.command('/api/overlay/preview-rule', partial(overlay_previews.saved_rule, studio),
                    fields=('revision', 'rule_id', 'tier_id', 'clip'))
    actions.command('/api/overlay/preview', overlay_previews.publish,
                    accepts=lambda body: body.keys() in ({'animation'}, {'animation', 'kind'}))
    actions.command('/api/interactions/bind', store.interactions.bind, fields=('kind', 'reward_id'))
    actions.command('/api/interactions/complete', store.interactions.complete, fields=('item_id',))
    actions.command('/api/interactions/start', store.interactions.start, fields=('item_id', 'seconds'))
    actions.command('/api/interactions/create', store.interactions.create, fields=('request_id', 'title', 'completion', 'target'))
    actions.command('/api/interactions/progress', store.interactions.progress, fields=('item_id', 'count'))
    register_core_actions(actions, settings, store, challenges, rewards, community)
    for register in features:
        register(actions, store.credit_owed_once)
    account = account_reader(settings, store, rewards, challenges, studio, registration,
                             camera_feed, desktop, streamlabs, donation_workers)
    reads = read_routes(settings, store, oauth, token_service, twitch_data, community, challenges,
                        lambda: REACT_ENTRY, registration, streamlabs, account=account,
                        shared_board=leaderboard_reader(boards, avatars),
                        overlays=OverlayReader(store, overlay_previews, access=studio.access),
                        beta_enabled=studio.beta_enabled)
    return build_handler(settings, store.session, reads, actions,
                         partial(handle_event, store, settings.eventsub_secret), action_error, camera_feed, desktop,
                         traffic=traffic or BandwidthGuard(settings.database, settings.bandwidth_guard))


def service_runtime(settings, store, traffic):
    """Build fresh workers on rollover. Stopped workers may own closed sockets."""
    oauth = TwitchOAuth(settings.client_id, settings.client_secret, settings.origin + '/auth/callback')
    tokens = TokenService(store, oauth)
    twitch_data = TwitchData(store, tokens, settings.client_id)
    donation_workers = DonationWorkers(Donations(store))
    handler = make_handler(settings, store, oauth, tokens, twitch_data, donation_workers,
                           features=FEATURES, traffic=traffic)
    workers = [tokens, twitch_data, donation_workers]
    if settings.enable_events or settings.local_eventsub:
        if settings.local_eventsub:
            subscriptions = LocalEventSub(store, tokens, settings.client_id, settings.community_owner_id)
        else:
            subscriptions = SubscriptionService(store, tokens, EventSubAPI(settings.client_id, settings.client_secret),
                                                settings.origin + '/eventsub', settings.eventsub_secret)
        workers.extend([subscriptions, SubscriptionMonitor(
            store, twitch_data, owner=settings.community_owner_id if settings.local_eventsub else None),
            BadgeService(store, tokens, settings.client_id)])
    return handler, workers


class CloudServer(BoundedHTTPServer):
    """Keep the health endpoint alive without polling Twitch during maintenance."""

    def __init__(self, address, runtime, traffic):
        self.runtime = runtime
        self.traffic = traffic
        handler, self.workers = runtime()
        self.running = False
        super().__init__(address, handler)

    def service_actions(self):
        if self.traffic.level() >= EMERGENCY:
            self.stop_workers()
        elif not self.running:
            if not self.workers:
                self.RequestHandlerClass, self.workers = self.runtime()
            self.running = True
            for worker in self.workers:
                worker.start()

    def stop_workers(self):
        if self.running:
            self.running = False
            for worker in reversed(self.workers):
                worker.stop()
            self.workers = []


def main(*, bind_host='127.0.0.1'):
    settings = Settings.from_environment()
    store = Store(settings.database, settings.encryption_key)
    # Local settlement needs no network, even during traffic maintenance.
    store.seasonal = Seasonal(store) if settings.rollover_enabled else None
    traffic = BandwidthGuard(settings.database, settings.bandwidth_guard)
    server = CloudServer((bind_host, settings.port), partial(service_runtime, settings, store, traffic), traffic)
    print(f'Listening on {bind_host}:{settings.port}. Live events configured: {settings.events_available}. Camera preview: /camera.')
    try:
        if store.seasonal:
            store.seasonal.start()
        server.service_actions()
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        if store.seasonal:
            store.seasonal.stop()
        server.stop_workers()
        server.server_close()
