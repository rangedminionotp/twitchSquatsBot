"""Independent polling of Twitch membership, outside the EventSub settlement path."""
import json
import logging
import threading
import time
from urllib.error import HTTPError

from squat_capture.cloud.integrations.twitch.renewals.subscription_audit import GRACE, INTERVAL, save_snapshot
from squat_capture.cloud.integrations.twitch.renewals.subscription_rules import SUBSCRIPTION, RESUBSCRIPTION, SUBSCRIPTION_TIERS
from squat_capture.cloud.integrations.twitch.eventsub.subscriptions import SCOPES, desired
from squat_capture.cloud.integrations.twitch.twitch_data import RewardError


class ListError(ValueError):
    """Only constant error codes are safe to show or log."""


def failure_reason(exc):
    if isinstance(exc, ListError):
        return str(exc)
    if isinstance(exc, (RewardError, HTTPError)):
        status = exc.status if isinstance(exc, RewardError) else exc.code
        return {401:'permission', 403:'permission', 429:'limited'}.get(status, 'upstream')
    if isinstance(exc, OSError):
        return 'network'
    if isinstance(exc, (KeyError, TypeError, AttributeError)):
        return 'format'
    return 'internal'


def fetch_members(twitch, uid, stopping):
    """Validate the complete cursor chain, even when total excludes some returned seats."""
    members, total = _scan(twitch, uid, stopping, 100)
    if len(members) > total:
        # A second traversal with different page boundaries must return the
        # exact same identities and tiers before we accept extra seats.
        again, count = _scan(twitch, uid, stopping, 50)
        if count != total or again != members:
            raise ListError('unstable')
    return members


def _scan(twitch, uid, stopping, size):
    query = {'broadcaster_id': uid, 'first': size}
    members, cursors = {}, set()
    total = None
    while not stopping.is_set():
        page = twitch.get(uid, 'subscriptions', query.copy(), SCOPES[SUBSCRIPTION])
        if (type(page['total']) is not int or page['total'] < 0 or not isinstance(page['data'], list)
                or (total is not None and total != page['total'])):
            raise ListError('unstable')
        total = page['total']
        for row in page['data']:
            viewer = row['user_id']
            trial = row.get('is_free_trial', False)
            if row['broadcaster_id'] != uid or not isinstance(viewer, str) or not viewer.isdecimal():
                raise ListError('identity')
            if viewer in members:
                raise ListError('duplicate')
            if row['tier'] not in SUBSCRIPTION_TIERS:
                raise ListError('tier')
            if type(row['is_gift']) is not bool or type(trial) is not bool:
                raise ListError('flags')
            name = row.get('user_name') or row['user_login']
            if not isinstance(name, str) or not name.strip():
                raise ListError('name')
            tier = None if row['is_gift'] or trial or viewer == uid else row['tier']
            login = row.get('user_login') or ''
            members[viewer] = (tier, name[:100], login.lower())
        cursor = page['pagination'].get('cursor')
        if not cursor:
            if len(members) < total:
                raise ListError('incomplete')
            return members, total
        # Deleted accounts can leave a completely empty intermediate page.
        if not isinstance(cursor, str) or cursor in cursors or len(cursors) > total // size + 100:
            raise ListError('cursor')
        cursors.add(cursor)
        query['after'] = cursor
    return {}, 0


class SubscriptionMonitor:
    def __init__(self, store, twitch, clock=time.time, *, owner=None):
        self.store, self.twitch, self.clock = store, twitch, clock
        self.owner = owner
        self.stopping = threading.Event()
        self.thread = None

    def _claim(self, uid, now):
        with self.store.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            listener = db.execute("""SELECT enabled FROM listeners JOIN rules USING(user_id)
                                     WHERE user_id=?""", (uid,)).fetchone()
            if not listener or not listener[0] or SUBSCRIPTION not in desired(self.store.read_rules(db, uid)):
                return False
            row = db.execute("""SELECT attempted,checked,failed,pending FROM subscription_checks
                                WHERE user_id=?""", (uid,)).fetchone()
            if row and now - row['attempted'] < INTERVAL:
                # Coalesce bursts. Also recheck new members after allowing for late notices.
                if now - row['attempted'] < GRACE:
                    return False
                if not row['failed'] and row['checked'] is not None:
                    waiting = any(item['seen'] == row['checked'] for item in json.loads(row['pending']))
                    if not waiting and not db.execute("""
                        SELECT 1 FROM event_receipts WHERE user_id=? AND created>=? AND kind IN (?,?) LIMIT 1
                    """, (uid, row['checked'], SUBSCRIPTION, RESUBSCRIPTION)).fetchone():
                        return False
            db.execute("""INSERT INTO subscription_checks(user_id,attempted) VALUES(?,?)
                          ON CONFLICT(user_id) DO UPDATE SET attempted=excluded.attempted""", (uid, now))
            return True

    def check(self, uid):
        now = self.clock()
        if not self._claim(uid, now):
            return
        try:
            current = fetch_members(self.twitch, uid, self.stopping)
            if self.stopping.is_set():
                return
            with self.store.connection() as db:
                # A pause, rules change or another scan invalidates the in-flight result.
                state = db.execute('SELECT * FROM subscription_checks WHERE user_id=? AND attempted=?',
                                   (uid, now)).fetchone()
                if state:
                    save_snapshot(db, uid, state, current, now)
        except Exception as exc:
            # Do not replace a good baseline, log tokens or expose provider errors to the UI.
            reason = failure_reason(exc)
            logging.warning('Subscription check failed (%s)', reason)
            with self.store.connection() as db:
                db.execute('UPDATE subscription_checks SET failed=1,error_code=? WHERE user_id=? AND attempted=?',
                           (reason, uid, now))

    def tick(self):
        for uid in self.store.credential_users():
            if self.stopping.is_set():
                return
            if self.owner is not None and uid != self.owner:
                continue
            try:
                self.check(uid)
            except Exception:
                logging.warning('Could not persist subscription check')

    def start(self):
        def run():
            while not self.stopping.is_set():
                try:
                    self.tick()
                except Exception:
                    logging.warning('Subscription checks unavailable')
                self.stopping.wait(60)
        self.thread = threading.Thread(target=run, daemon=True, name='subscription-checks')
        self.thread.start()

    def stop(self):
        self.stopping.set()
        if self.thread:
            self.thread.join(timeout=2)
