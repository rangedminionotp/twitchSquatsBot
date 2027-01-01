"""Cloud storage facade. Repositories share one transaction and notification policy."""
import sqlite3
from contextlib import contextmanager
from pathlib import Path

from cryptography.fernet import Fernet
from squat_capture.cloud.reports.activity import activity_audit
from squat_capture.cloud.storage import schema
from squat_capture.cloud.overlay.live import supporter_queries
from squat_capture.cloud.accounts.account_repository import AccountRepository, SESSION_SECONDS
from squat_capture.cloud.rewards.settlement.event_repository import EventRepository
from squat_capture.cloud.live.challenges.interaction_challenges import InteractionChallenges
from squat_capture.cloud.integrations.twitch.eventsub.listener_repository import ListenerRepository
from squat_capture.cloud.overlay.live.overlay_repository import OverlayRepository
from squat_capture.cloud.overlay.live.overlay_updates import OverlayUpdates
from squat_capture.cloud.rewards.rules.reward_repository import read_rules, write_rules
from squat_capture.cloud.auth.token_hash import digest


class Store:
    def check_health(self):
        with self.connection() as db:
            db.execute('SELECT 1')

    def __init__(self, path, encryption_key):
        self.seasonal = None
        self.overlay_updates = OverlayUpdates()
        self.console_updates = OverlayUpdates(capacity=6, per_owner=2)
        self.cipher = Fernet(encryption_key)
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.connection() as db:
            schema.install(db)
        self.interactions = InteractionChallenges(self.connection)

        self.accounts = AccountRepository(self.connection, self.cipher)
        self.listeners = ListenerRepository(self.connection)
        self.overlays = OverlayRepository(self.connection, self.cipher, self.interactions)
        self.events = EventRepository(self.connection, self.interactions)

    @contextmanager
    def connection(self, *, notify_uid=None):
        db = sqlite3.connect(self.path, timeout=10)
        db.row_factory = sqlite3.Row
        db.execute('PRAGMA foreign_keys=ON')
        try:
            with db:
                yield db
            # Only wake readers after a successful commit, never on an exception.
            if notify_uid and db.total_changes:
                self.overlay_updates.notify(notify_uid)
                self.console_updates.notify(notify_uid)
        finally:
            db.close()

    def start_oauth(self, purpose='admin', *, session_binding=None):
        return self.accounts.start_oauth(purpose, session_binding=session_binding)

    def consume_oauth(self, state, binding, *, streamlabs=False):
        return self.accounts.consume_oauth(state, binding, streamlabs=streamlabs)

    def registration_open(self):
        return self.accounts.registration_open()

    def set_registration_open(self, enabled):
        return self.accounts.set_registration_open(enabled)

    def login(self, identity, tokens, role='admin', *, check_admission=None, preserve_scopes=()):
        return self.accounts.login(identity, tokens, role, check_admission=check_admission, preserve_scopes=preserve_scopes)

    def credential_snapshot(self, uid):
        return self.accounts.credential_snapshot(uid)

    def credential_users(self):
        return self.accounts.credential_users()

    def auth_health(self, uid):
        return self.accounts.auth_health(uid)

    def save_credentials_if_current(self, uid, previous, tokens, state):
        return self.accounts.save_credentials_if_current(uid, previous, tokens, state)

    def session(self, token):
        return self.accounts.session(token)

    def logout(self, token):
        return self.accounts.logout(token)

    def delete_account(self, uid):
        return self.accounts.delete_account(uid)

    def delete_viewer_data(self, uid, protected_owner_id=''):
        return self.accounts.delete_viewer_data(uid, protected_owner_id)

    def guide(self, uid, action):
        return self.accounts.guide(uid, action)

    def guide_state(self, uid):
        return self.accounts.guide_state(uid)

    def profile(self, uid, *, include_completion=False):
        return self.accounts.profile(uid, include_completion=include_completion)

    def set_avatar(self, uid, url):
        return self.accounts.set_avatar(uid, url)

    def onboarding_pending(self, uid):
        return self.accounts.onboarding_pending(uid)

    def finish_onboarding(self, uid):
        return self.accounts.finish_onboarding(uid)

    def listener(self, uid):
        return self.listeners.listener(uid)

    def enable_listener(self, uid, enabled):
        return self.listeners.enable_listener(uid, enabled)

    def listener_message(self, uid, message):
        return self.listeners.listener_message(uid, message)

    def subscriptions(self, uid):
        return self.listeners.subscriptions(uid)

    def expect_subscription(self, uid, kind, callback):
        return self.listeners.expect_subscription(uid, kind, callback)

    def save_subscription(self, uid, kind, remote_id, status):
        return self.listeners.save_subscription(uid, kind, remote_id, status)

    def forget_subscription(self, uid, kind):
        return self.listeners.forget_subscription(uid, kind)

    def accept_subscription(self, sub, message_type):
        return self.listeners.accept_subscription(sub, message_type)

    def observe_stream(self, uid, stream):
        return self.overlays.observe_stream(uid, stream)

    def stream_unavailable(self, uid):
        return self.overlays.stream_unavailable(uid)

    def stream_summary(self, uid):
        return self.overlays.stream_summary(uid)

    def rotate_overlay(self, uid):
        return self.overlays.rotate_overlay(uid)

    def overlay_hash(self, uid):
        return self.overlays.overlay_hash(uid)

    def overlay_owner(self, token):
        return self.overlays.overlay_owner(token)

    def overlay_link(self, uid, origin):
        return self.overlays.overlay_link(uid, origin)

    def overlay_animation(self, uid):
        return self.overlays.overlay_animation(uid)

    def save_overlay_animation(self, uid, animation):
        return self.overlays.save_overlay_animation(uid, animation)

    def overlay(self, token, include_stream=False, include_challenge=False, *, access=None):
        return self.overlays.overlay(token, include_stream, include_challenge, access=access)

    def broadcaster_overlay(self, uid, *, access=None):
        return self.overlays.broadcaster_overlay(uid, access=access)

    def set_owed(self, uid, value):
        if type(value) is not int or not 0 <= value <= 1000000000:
            raise ValueError('Owed must be a whole number between 0 and 1000000000')
        with self.connection(notify_uid=uid) as db:
            db.execute('BEGIN IMMEDIATE')
            activity_audit.adjustment(db, uid, value)
            db.execute('UPDATE users SET owed=? WHERE id=?', (value, uid))
        return self.profile(uid)

    latest_supporter = staticmethod(supporter_queries.latest_supporter)
    stream_debt_totals = staticmethod(supporter_queries.stream_debt_totals)
    stream_supporters = staticmethod(supporter_queries.stream_supporters)
    supporters_between = staticmethod(supporter_queries.supporters_between)
    ranked_supporters = staticmethod(supporter_queries.ranked_supporters)

    read_overlay_animation = staticmethod(OverlayRepository.read_overlay_animation)
    record_support_viewer = staticmethod(EventRepository.record_support_viewer)
    record_support_quantity = staticmethod(EventRepository.record_support_quantity)
    insert_event_receipt = staticmethod(EventRepository.insert_event_receipt)
    apply_owed_delta = staticmethod(EventRepository.apply_owed_delta)
    point_redemptions_for_day = staticmethod(EventRepository.point_redemptions_for_day)

    read_rules = staticmethod(read_rules)
    write_rules = staticmethod(write_rules)

    def rules(self, uid):
        with self.connection() as db:
            return self.read_rules(db, uid)

    def save_rules(self, uid, values):
        with self.connection() as db:
            return self.write_rules(db, uid, values)

    def queue(self, uid):
        return self.events.queue(uid)

    def receive_event(self, uid, kind, message_id, event):
        return self.events.receive_event(uid, kind, message_id, event)

    def credit_owed_once(self, uid, source, event_id, amount):
        return self.events.credit_owed_once(uid, source, event_id, amount)

    def record_debt_notification(self, uid, notification):
        return self.events.record_debt_notification(uid, notification)
