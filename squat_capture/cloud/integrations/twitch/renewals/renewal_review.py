"""Private renewal evidence and explicit, report-only review decisions."""
import json
import time
from collections import defaultdict

from squat_capture.cloud.reports.shared.receipt_identity import viewer_reference
from squat_capture.cloud.integrations.twitch.renewals.renewal_evidence import badge_months, subscriber_report
from squat_capture.cloud.live.challenges.rep_rules import ChallengeConflict
from squat_capture.cloud.integrations.twitch.renewals.subscription_audit import DAY, GRACE, INTERVAL, subscription_records, subscription_status
from squat_capture.cloud.integrations.twitch.renewals.subscription_rules import SUBSCRIPTION


def _snapshot(db, uid, now):
    row = db.execute('SELECT * FROM subscription_checks WHERE user_id=?', (uid,)).fetchone()
    if not row or not row['checked'] or row['failed'] or now - row['checked'] > 2 * INTERVAL:
        raise ChallengeConflict('Wait for a successful Twitch subscription check, then try again.')
    return row


def _history(db, uid):
    history = defaultdict(list)
    for record in subscription_records(db, uid, 0):
        history[record['viewer_id']].append(record)
    return history


def _observe(db, uid, viewer, login, months, source, now, records=None):
    previous = db.execute('''SELECT MAX(months) FROM renewal_observations
                             WHERE user_id=? AND viewer_id=?''', (uid, viewer)).fetchone()[0] or 0
    if months <= previous:
        if months == previous:
            db.execute("""UPDATE renewal_observations SET source='both' WHERE user_id=? AND viewer_id=?
                          AND months=? AND source NOT IN (?, 'both')""", (uid, viewer, months, source))
        return 'unchanged'
    if records is None:
        records = _history(db, uid)[viewer]
    known = max((r['months'] or 0 for r in records), default=0)
    prior = max(previous, known)
    if months <= prior:
        # Cache known tenure too, so subsequent chat lines do not rescan receipts.
        db.execute('INSERT INTO renewal_observations VALUES(?,?,?,?,?,?,?,?)',
                   (uid, viewer, login, months, None, now, source, 'matched'))
        return 'unchanged'
    # A first sighting is a baseline, never evidence of an unrecorded charge.
    decision = 'pending' if prior else 'baseline'
    db.execute('INSERT INTO renewal_observations VALUES(?,?,?,?,?,?,?,?)',
               (uid, viewer, login, months, prior, now, source, decision))
    return decision


def observe_badge(store, uid, event):
    signal = badge_months(uid, event)
    if not signal:
        return
    viewer, months = signal
    now = time.time()
    with store.connection() as db:
        seen = db.execute("""SELECT 1 FROM renewal_observations WHERE user_id=? AND viewer_id=?
                             AND months=? AND source IN ('badge','both')""", (uid, viewer, months)).fetchone()
        if seen:
            return
        db.execute('BEGIN IMMEDIATE')
        try:
            state = _snapshot(db, uid, now)
        except ChallengeConflict:
            return
        if state['badge_status'] == 'off' or viewer not in json.loads(state['members']):
            return
        name = event.get('chatter_user_name') or event.get('chatter_user_login')
        if not isinstance(name, str) or not name.strip():
            return
        return _observe(db, uid, viewer, name[:100], months, 'badge', now)


def _covered(item, records, when):
    # Unknown-tenure notices can be batch progress, not just positive awards.
    return any(r['months'] == item['months'] or
               (not r['months'] and abs(r['created'] - when) <= DAY)
               for r in records)


def review_status(db, uid, now):
    rows = db.execute("""SELECT * FROM renewal_observations WHERE user_id=? AND decision='pending'
                         ORDER BY observed DESC, viewer COLLATE NOCASE""", (uid,)).fetchall()
    records = _history(db, uid) if rows else {}
    items = []
    for row in rows:
        name, viewer = row['viewer'], row['viewer_id']
        if _covered(row, records[viewer], row['observed']):
            continue
        items.append(dict(viewer=name, viewer_ref=viewer_reference(uid, SUBSCRIPTION, name, viewer),
                          prior=row['prior'], months=row['months'], source=row['source'],
                          observed=row['observed'], waiting=now-row['observed'] < GRACE))
    unit, reps = db.execute('SELECT sub_unit,sub_reps FROM rules WHERE user_id=?', (uid,)).fetchone()
    return dict(items=items, amount=reps if unit == 1 else None)


class RenewalReview:
    def __init__(self, store):
        self.store = store

    def register(self, actions):
        actions.command('/api/studio/notifications', self.notifications)
        actions.command('/api/studio/renewals/import', self.report, fields=('csv',), max_body=3_000_000)
        actions.command('/api/studio/renewals/badges', self.badges, fields=('enabled',))
        actions.command('/api/studio/renewals/review', self.review,
                        fields=('viewer_ref', 'months', 'decision', 'created', 'amount'))

    def notifications(self, uid):
        """One read snapshot, without fetching avatars or recalculating the Activity totals."""
        with self.store.connection() as db:
            db.execute('BEGIN')
            now = time.time()
            status = subscription_status(db, uid, now)
            if not status:
                return {'subscriptions': None}
            items = [item for item in review_status(db, uid, now)['items'] if not item['waiting']]
            return {'subscriptions': {**status, 'renewals': items[:25], 'renewal_count': len(items)}}

    def badges(self, uid, enabled):
        if type(enabled) is not bool:
            raise ValueError()
        if enabled and 'user:read:chat' not in (self.store.credential_snapshot(uid)[1].get('scopes') or []):
            raise ChallengeConflict('Authorize read-only chat access first.')
        with self.store.connection() as db:
            status = 'connecting' if enabled else 'off'
            if not db.execute('UPDATE subscription_checks SET badge_status=? WHERE user_id=?',
                              (status, uid)).rowcount:
                raise ChallengeConflict('Subscription checks are paused.')
            return dict(badge_status=status)

    def report(self, uid, csv):
        entries = subscriber_report(csv)
        now = time.time()
        with self.store.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            state = _snapshot(db, uid, now)
            members, logins = json.loads(state['members']), json.loads(state['logins'])
            owner = db.execute('SELECT login FROM users WHERE id=?', (uid,)).fetchone()[0].lower()
            if owner not in entries:
                raise ChallengeConflict('Check the channel. This CSV does not include your broadcaster login.')
            records = _history(db, uid)
            counts = dict(excluded=0, unmatched=0, baseline=0, unchanged=0, pending=0)
            for login, entry in entries.items():
                if login == owner or not entry:
                    counts['excluded'] += 1
                    continue
                viewer = logins.get(login)
                if not viewer or members.get(viewer) != entry[0]:
                    counts['unmatched'] += 1
                    continue
                result = _observe(db, uid, viewer, login, entry[1], 'csv', now, records[viewer])
                counts[result] += 1
            return dict(summary=counts, review=review_status(db, uid, now))

    def review(self, uid, viewer_ref, months, decision, created, amount):
        if (type(months) is not int or not 1 <= months <= 12000 or not isinstance(viewer_ref, str)
                or decision not in ('dismiss', 'confirm')):
            raise ValueError()
        now = time.time()
        with self.store.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            row = next((r for r in db.execute("""SELECT * FROM renewal_observations
                        WHERE user_id=? AND months=? AND decision='pending'""", (uid, months))
                        if viewer_reference(uid, SUBSCRIPTION, r['viewer'], r['viewer_id']) == viewer_ref), None)
            if not row:
                raise ChallengeConflict('Already reviewed or unavailable. Refresh Activity.')
            viewer = row['viewer_id']
            if decision == 'confirm':
                state = _snapshot(db, uid, now)
                if now - row['observed'] < GRACE or viewer not in json.loads(state['members']):
                    raise ChallengeConflict('Wait for notices and check current membership before confirming.')
                if type(created) is not int or not 946684800 <= created <= min(now, row['observed']):
                    raise ChallengeConflict('Enter a verified renewal time no later than the observation.')
                records = _history(db, uid)[viewer]
                existing = db.execute("""SELECT 1 FROM subscription_credits WHERE user_id=? AND twitch_id=?
                                         AND (months=? OR created=?)""", (uid, viewer, months, created)).fetchone()
                if (existing or _covered(row, records, row['observed'])
                        or any(abs(r['created'] - created) <= DAY for r in records)):
                    raise ChallengeConflict('An existing record may already cover this renewal. Refresh Activity.')
                unit, reps = db.execute('SELECT sub_unit,sub_reps FROM rules WHERE user_id=?', (uid,)).fetchone()
                if unit != 1 or type(amount) is not int or amount != reps or reps <= 0:
                    raise ChallengeConflict('Check the current single-sub rate and refresh Activity.')
                db.execute("""INSERT INTO subscription_credits
                    (user_id,event_key,created,twitch_id,viewer,label,amount,months)
                    VALUES(?,?,?,?,?,'Resub · Manual',?,?)""",
                    (uid, f'renewal:{viewer}:{months}', created, viewer, row['viewer'], amount, months))
            db.execute('UPDATE renewal_observations SET decision=? WHERE user_id=? AND viewer_id=? AND months=?',
                       (decision, uid, viewer, months))
            return dict(review=review_status(db, uid, now))
