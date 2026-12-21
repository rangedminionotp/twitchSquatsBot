"""Record an event and its effects in one transaction, with receipt deduplication."""
import time

from squat_capture.cloud import activity_audit
from squat_capture.cloud.activity_records import record_twitch
from squat_capture.cloud.debt_rules import DebtChange, advance_batch, batch_kind, event_change
from squat_capture.cloud.events import debt_notification
from squat_capture.cloud.rep_rules import local_day_bounds
from squat_capture.cloud.reward_repository import read_rules
from squat_capture.cloud.studio_publication import reaction_received, record_redemption
from squat_capture.cloud.subscription_rules import SUBSCRIPTION_PAIR_WINDOW_SECONDS, counterpart_kind
from squat_capture.squat_rates import MAX_OWED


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
        """Commit a receipt and any owed balance, queue, or alert changes."""
        with self.connection(notify_uid=uid) as db:
            db.execute('BEGIN IMMEDIATE')
            user = db.execute('SELECT owed FROM users WHERE id=?', (uid,)).fetchone()
            if not user:
                raise ValueError('Unknown broadcaster')
            auth = db.execute('SELECT state FROM auth_health WHERE user_id=?',(uid,)).fetchone()
            if auth and auth['state'] == 'reconnect_required':
                raise ValueError('Broadcaster authorization revoked')
            rules = read_rules(db, uid)
            change = event_change(notification.event, rules, user['owed'])
            if notification.event.kind == 'reward':
                key = notification.key
                if reaction_received(db, uid, key) or db.execute(
                        'SELECT 1 FROM event_receipts WHERE user_id=? AND event_key=?', (uid, key)).fetchone():
                    return False
                reward = notification.event.reward_id
                kind = self.interactions.bound_kind(db, uid, reward)
                # Classify before daily caps and batching. A zero settlement can still be an exercise.
                presentation_only = not kind and change == DebtChange()
                routed = record_redemption(db, uid, key, reward, presentation_only=presentation_only)
                if routed and presentation_only:
                    return True
                if kind:
                    self.insert_event_receipt(db, uid, key, notification.receipt_kind, 0, time.time())
                    self.interactions.enqueue(db, uid, kind, notification.queue_viewer)
                    record_twitch(db, uid, notification, reason='Queued as a separate challenge')
                    return True
            reason = None
            now = time.time()
            budgeted = change.fries or change.points_order or change.queue_target > 0
            limit = rules['reward_daily_limit']
            viewer_id, redeemed_at = notification.viewer_id, notification.redeemed_at
            has_identity = isinstance(viewer_id, str) and viewer_id.isdecimal() and redeemed_at is not None
            if budgeted and limit:
                if not has_identity:
                    raise ValueError('Missing redemption viewer ID or timestamp')
                if self.point_redemptions_for_day(db, uid, viewer_id, redeemed_at) >= limit:
                    change = DebtChange()
                    reason = f'Viewer daily limit reached ({limit})'
                    budgeted = False
            opposite = counterpart_kind(notification.receipt_kind) if change.amount > 0 else None
            subscriber = notification.support_viewer_id
            tier = notification.subscription_tier
            notice_at = notification.notified_at if notification.notified_at is not None else now
            matchable = opposite and isinstance(subscriber, str) and subscriber.isdecimal() and tier in ('1000', '2000', '3000')
            pair = None
            if matchable:
                window = SUBSCRIPTION_PAIR_WINDOW_SECONDS
                pair = db.execute('''SELECT event_key FROM subscription_notices
                    WHERE user_id=? AND viewer_id=? AND tier=? AND kind=? AND paired=0
                    AND notified_at BETWEEN ? AND ? ORDER BY ABS(notified_at-?),event_key LIMIT 1''',
                                  (uid, subscriber, tier, opposite, notice_at-window, notice_at+window, notice_at)).fetchone()
                if pair:
                    change = DebtChange()
                    reason = 'Already counted with the matching subscription notification'
            batch = batch_kind(notification.event, change)
            if batch and rules[batch + '_unit'] > 1:
                progress = db.execute('SELECT progress FROM reward_batches WHERE user_id=? AND kind=?',
                                      (uid, batch)).fetchone()
                count, change = advance_batch(change, progress[0] if progress else 0, rules[batch + '_unit'])
                if count:
                    reason = f"Waiting for more events · {count} / {rules[batch + '_unit']}"
            else:
                batch = None
            if not self.insert_event_receipt(db, uid, notification.key, notification.receipt_kind, change.amount, now):
                return False
            record_twitch(db, uid, notification, rules, change, reason, paired=pair is not None)
            if batch:
                db.execute('INSERT INTO reward_batches VALUES(?,?,?) ON CONFLICT(user_id,kind) '
                           'DO UPDATE SET progress=excluded.progress', (uid, batch, count))
            if matchable:
                db.execute('INSERT INTO subscription_notices VALUES(?,?,?,?,?,?,?)',
                           (uid, notification.key, notification.receipt_kind, subscriber, tier, notice_at, int(pair is not None)))
                if pair:
                    db.execute('UPDATE subscription_notices SET paired=1 WHERE user_id=? AND event_key=?',
                               (uid, pair['event_key']))
            if notification.subscription_months is not None:
                # The first notification owns the contribution, even if the message came second.
                credited_key = pair['event_key'] if pair else notification.key
                db.execute('''INSERT INTO subscription_tenure(user_id,event_key,months) VALUES(?,?,?)
                              ON CONFLICT(user_id,event_key) DO UPDATE SET months=MAX(months,excluded.months)''',
                           (uid, credited_key, notification.subscription_months))
            if change.points_order:
                self.record_support_viewer(db, uid, notification.key, notification.queue_viewer, notification.viewer_id)
            elif notification.event.kind != 'reward' and change.amount > 0:
                self.record_support_viewer(db, uid, notification.key, notification.support_viewer, notification.support_viewer_id)
                if notification.event.kind in ('gift', 'bits'):
                    self.record_support_quantity(db, uid, notification.key, notification.event.quantity)
            if budgeted and has_identity:
                db.execute('INSERT INTO point_redemption_usage VALUES(?,?,?)', (uid, viewer_id, redeemed_at))
            self.apply_owed_delta(db, uid, change.amount)
            if change.fries:
                db.execute(
                    'INSERT INTO fries_alerts VALUES(?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET '
                    'event_key=excluded.event_key,viewer=excluded.viewer,removed=excluded.removed,created=excluded.created',
                    (uid, notification.key, notification.fries_viewer, -change.amount, now),
                )
            if change.queue_target:
                db.execute('INSERT INTO challenges(user_id,event_key,viewer,target) VALUES(?,?,?,?)',
                           (uid, notification.key, notification.queue_viewer, change.queue_target))
            return True

    @staticmethod
    def point_redemptions_for_day(db, uid, viewer_id, redeemed_at):
        timezone = db.execute('SELECT timezone FROM broadcaster_rep_limits WHERE user_id=?', (uid,)).fetchone()
        start, end = local_day_bounds(redeemed_at, timezone['timezone'] if timezone else None)
        return db.execute('SELECT COUNT(*) FROM point_redemption_usage '
                          'WHERE user_id=? AND viewer_id=? AND redeemed_at>=? AND redeemed_at<?',
                          (uid, viewer_id, start, end)).fetchone()[0]
