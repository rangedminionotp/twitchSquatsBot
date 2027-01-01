"""Record an event and its effects in one transaction, with receipt deduplication."""
import time

from squat_capture.cloud.reports.activity import activity_audit
from squat_capture.cloud.reports.activity.activity_records import record_twitch
from squat_capture.cloud.rewards.rules.debt_rules import DebtChange, event_change
from squat_capture.cloud.rewards.settlement.event_settlement import plan_settlement, settle_event
from squat_capture.cloud.integrations.twitch.eventsub.events import debt_notification
from squat_capture.cloud.live.challenges.rep_rules import local_day_bounds
from squat_capture.cloud.rewards.rules.reward_repository import read_rules
from squat_capture.cloud.overlay.studio.studio_publication import reaction_received, record_redemption
from squat_capture.cloud.integrations.twitch.renewals.subscription_rules import SUBSCRIPTION_PAIR_WINDOW_SECONDS
from squat_capture.shared.support.squat_rates import MAX_OWED


class EventRepository:
    def __init__(self, connection, interactions):
        self.connection = connection
        self.interactions = interactions

    @staticmethod
    def record_support_viewer(db, uid, event_key, viewer, viewer_id=None):
        if not isinstance(viewer, str) or not (viewer := viewer.strip()[:100]):
            return
        identity = f'twitch:{viewer_id}' if isinstance(viewer_id, str) and viewer_id.isdecimal() else viewer.casefold()
        if event_key.startswith(('streamlabs:', 'streamelements:')):
            identity = event_key.split(':', 1)[0] + ':' + viewer.casefold()
        db.execute('INSERT INTO support_receipt_viewers VALUES(?,?,?,?)', (uid, event_key, identity, viewer))

    @staticmethod
    def record_support_quantity(db, uid, event_key, quantity, currency=None):
        db.execute('INSERT INTO support_receipt_details VALUES(?,?,?,?)',
                   (uid, event_key, str(quantity), currency))

    def queue(self, uid):
        with self.connection() as db:
            return [dict(row) for row in db.execute("SELECT seq,viewer,target,done FROM challenges WHERE user_id=? AND done<target AND event_key NOT LIKE 'free:%' ORDER BY seq", (uid,))]

    def receive_event(self, uid, kind, message_id, event):
        """Compatibility entry point for callers with an EventSub payload."""
        return self.record_debt_notification(uid, debt_notification(uid, kind, message_id, event))

    @staticmethod
    def insert_event_receipt(db, uid, key, kind, amount, now):
        return bool(db.execute('INSERT OR IGNORE INTO event_receipts VALUES(?,?,?,?,?)',
                               (uid, key, kind, amount, now)).rowcount)

    @staticmethod
    def apply_owed_delta(db, uid, amount):
        updated = db.execute('UPDATE users SET owed=owed+? WHERE id=? AND owed+?<=?',
                             (amount, uid, amount, MAX_OWED))
        if not updated.rowcount:
            raise ValueError('Counter limit reached')

    def credit_owed_once(self, uid, source, event_id, amount):
        """Apply a feature's credit once per broadcaster, source, and event."""
        if not isinstance(source, str) or not source or ':' in source:
            raise ValueError('Invalid credit source')
        if not isinstance(event_id, str) or not 1 <= len(event_id) <= 200:
            raise ValueError('Invalid credit event ID')
        if type(amount) is not int or not 1 <= amount <= MAX_OWED:
            raise ValueError('Invalid credit amount')
        with self.connection(notify_uid=uid) as db:
            db.execute('BEGIN IMMEDIATE')
            key = f'feature:{source}:{event_id}'
            if not self.insert_event_receipt(db, uid, key, source, amount, time.time()):
                return False
            activity_audit.event(db, uid, key)
            self.apply_owed_delta(db, uid, amount)
            return True

    def record_debt_notification(self, uid, notification):
        """Commit all effects together. Any error rolls back the receipt too."""
        with self.connection(notify_uid=uid) as db:
            db.execute('BEGIN IMMEDIATE')
            owed = self._authorized_balance(db, uid)
            rules = read_rules(db, uid)
            change = event_change(notification.event, rules, owed)
            now = time.time()
            if notification.event.kind == 'reward':
                handled = self._route_redemption(db, uid, notification, change, now)
                if handled is not None:
                    return handled

            plan = plan_settlement(notification, change, rules)
            notice_at = notification.notified_at if notification.notified_at is not None else now
            pair = self._match_subscription(db, uid, notification, plan.counterpart, notice_at)
            result = self._settle(db, uid, notification, plan, pair)
            if not self.insert_event_receipt(db, uid, notification.key, notification.receipt_kind,
                                             result.change.amount, now):
                return False
            record_twitch(db, uid, notification, rules, result.change, result.reason, paired=pair is not None)
            self._save_progress(db, uid, notification, plan, result)
            self._save_subscription(db, uid, notification, plan.counterpart, notice_at, pair)
            self._save_contribution(db, uid, notification, result.change)
            self.apply_owed_delta(db, uid, result.change.amount)
            self._save_challenge(db, uid, notification, result.change, now)
            return True

    @staticmethod
    def _authorized_balance(db, uid):
        row = db.execute('SELECT u.owed, a.state FROM users u LEFT JOIN auth_health a ON u.id=a.user_id '
                         'WHERE u.id=?', (uid,)).fetchone()
        if not row:
            raise ValueError('Unknown broadcaster')
        if row['state'] == 'reconnect_required':
            raise ValueError('Broadcaster authorization revoked')
        return row['owed']

    def _route_redemption(self, db, uid, notice, change, now):
        """Return False for a replay, True if fully handled, None for normal settlement."""
        key = notice.key
        if reaction_received(db, uid, key) or db.execute(
                'SELECT 1 FROM event_receipts WHERE user_id=? AND event_key=?', (uid, key)).fetchone():
            return False
        reward = notice.event.reward_id
        kind = self.interactions.bound_kind(db, uid, reward)
        # Classify before daily caps and batching. A zero settlement can still be an exercise.
        presentation_only = not kind and change == DebtChange()
        routed = record_redemption(db, uid, key, reward, presentation_only=presentation_only)
        if routed and presentation_only:
            return True
        if not kind:
            return None
        self.insert_event_receipt(db, uid, key, notice.receipt_kind, 0, now)
        self.interactions.enqueue(db, uid, kind, notice.queue_viewer)
        record_twitch(db, uid, notice, reason='Queued as a separate challenge')
        return True

    def _settle(self, db, uid, notice, plan, pair):
        used = 0
        if plan.daily_limit:
            used = self.point_redemptions_for_day(db, uid, notice.viewer_id, notice.redeemed_at)
        progress = 0
        if plan.batch:
            row = db.execute('SELECT progress FROM reward_batches WHERE user_id=? AND kind=?',
                             (uid, plan.batch)).fetchone()
            progress = row[0] if row else 0
        return settle_event(plan, used=used, paired=pair is not None, progress=progress)

    @staticmethod
    def _save_progress(db, uid, notice, plan, result):
        if result.progress is not None:
            db.execute('INSERT INTO reward_batches VALUES(?,?,?) ON CONFLICT(user_id,kind) '
                       'DO UPDATE SET progress=excluded.progress', (uid, plan.batch, result.progress))
        if result.record_usage:
            db.execute('INSERT INTO point_redemption_usage VALUES(?,?,?)', (uid, notice.viewer_id, notice.redeemed_at))

    @staticmethod
    def _match_subscription(db, uid, notice, opposite, at):
        if not opposite:
            return None
        window = SUBSCRIPTION_PAIR_WINDOW_SECONDS
        row = db.execute('''SELECT event_key FROM subscription_notices
            WHERE user_id=? AND viewer_id=? AND tier=? AND kind=? AND paired=0
            AND notified_at BETWEEN ? AND ? ORDER BY ABS(notified_at-?),event_key LIMIT 1''',
                         (uid, notice.support_viewer_id, notice.subscription_tier, opposite,
                          at-window, at+window, at)).fetchone()
        return row['event_key'] if row else None

    @staticmethod
    def _save_subscription(db, uid, notice, opposite, at, pair):
        if opposite:
            db.execute('INSERT INTO subscription_notices VALUES(?,?,?,?,?,?,?)',
                       (uid, notice.key, notice.receipt_kind, notice.support_viewer_id,
                        notice.subscription_tier, at, int(pair is not None)))
            if pair is not None:
                db.execute('UPDATE subscription_notices SET paired=1 WHERE user_id=? AND event_key=?', (uid, pair))
        if notice.subscription_months is not None:
            # The first notification owns the contribution even when the message came second.
            db.execute('''INSERT INTO subscription_tenure(user_id,event_key,months) VALUES(?,?,?)
                          ON CONFLICT(user_id,event_key) DO UPDATE SET months=MAX(months,excluded.months)''',
                       (uid, pair or notice.key, notice.subscription_months))

    def _save_contribution(self, db, uid, notice, change):
        if change.points_order:
            self.record_support_viewer(db, uid, notice.key, notice.queue_viewer, notice.viewer_id)
        elif notice.event.kind != 'reward' and change.amount > 0:
            self.record_support_viewer(db, uid, notice.key, notice.support_viewer, notice.support_viewer_id)
            if notice.event.kind in ('gift', 'bits'):
                self.record_support_quantity(db, uid, notice.key, notice.event.quantity)

    @staticmethod
    def _save_challenge(db, uid, notice, change, now):
        if change.fries:
            db.execute(
                'INSERT INTO fries_alerts VALUES(?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET '
                'event_key=excluded.event_key,viewer=excluded.viewer,removed=excluded.removed,created=excluded.created',
                (uid, notice.key, notice.fries_viewer, -change.amount, now),
            )
        if change.queue_target:
            db.execute('INSERT INTO challenges(user_id,event_key,viewer,target) VALUES(?,?,?,?)',
                       (uid, notice.key, notice.queue_viewer, change.queue_target))

    @staticmethod
    def point_redemptions_for_day(db, uid, viewer_id, redeemed_at):
        timezone = db.execute('SELECT timezone FROM broadcaster_rep_limits WHERE user_id=?', (uid,)).fetchone()
        start, end = local_day_bounds(redeemed_at, timezone['timezone'] if timezone else None)
        return db.execute('SELECT COUNT(*) FROM point_redemption_usage '
                          'WHERE user_id=? AND viewer_id=? AND redeemed_at>=? AND redeemed_at<?',
                          (uid, viewer_id, start, end)).fetchone()[0]
