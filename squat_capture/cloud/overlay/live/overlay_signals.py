"""Read-only alert projections. All sources use the caller's transaction and clock."""
from squat_capture.cloud.integrations.twitch.eventsub.events import CHEER, GIFT
from squat_capture.cloud.overlay.studio.studio_publication import live_bindings, publication
from squat_capture.cloud.integrations.twitch.renewals.subscription_rules import RESUBSCRIPTION, SUBSCRIPTION
from squat_capture.cloud.auth.token_hash import digest

ALERT_WINDOW_SECONDS = 6


def recent_alerts(db, uid, theme, animation, *, now):
    """Keep wire order and omit empty collections for existing SSE readers."""
    cutoff = now - ALERT_WINDOW_SECONDS
    doc = theme.get('template')
    triggers = {r['trigger']['type'] for r in doc['rules'] if r['enabled']} if doc else set()
    revision, bindings = publication(db, uid)
    result = {}
    if revision:
        result['studio_revision'] = revision
    signals = []
    if doc and (active := live_bindings(theme, bindings)):
        signals.extend(_points(db, uid, cutoff, revision, active))
    if 'donation' in triggers:
        signals.extend(_donations(db, uid, cutoff))
    if 'bits' in triggers:
        signals.extend(_cheers(db, uid, cutoff))
    if signals:
        result['signals'] = signals
    if 'set' in triggers or (theme.get('setAnimations') and theme.get('mascot', True)):
        # A new set can already be active by the time SSE wakes up.
        if completed := list(_completed_sets(db, uid, cutoff)):
            result['completed_sets'] = completed
    result['animation'] = animation
    if fries := _fries(db, uid, cutoff):
        result['fries'] = fries
    if support := _latest_support(db, uid, cutoff):
        result['support'] = support
    minimum_gifts = 1 if 'gift' in triggers else 5
    if subscriptions := list(_subscriptions(db, uid, cutoff, minimum_gifts)):
        result['subscriptions'] = subscriptions
    return result


def _points(db, uid, cutoff, revision, active):
    for item in db.execute('SELECT s.event_key,s.slot,COALESCE(r.amount,0) AS amount '
                           'FROM studio_redemptions s LEFT JOIN event_receipts r USING(user_id,event_key) '
                           'WHERE s.user_id=? AND s.revision=? AND s.created>? ORDER BY s.created',
                           (uid, revision, cutoff)):
        if item['slot'] in active:
            yield {
                'id':digest(item['event_key']), 'kind':'points', 'quantity':1,
                'slotId':item['slot'], 'added':item['amount']}


def _donations(db, uid, cutoff):
    for item in db.execute("""SELECT r.event_key, r.amount, d.quantity, d.currency, v.viewer
            FROM event_receipts r JOIN support_receipt_details d USING(user_id,event_key)
            LEFT JOIN support_receipt_viewers v USING(user_id,event_key)
            WHERE r.user_id=? AND r.created>? AND r.kind='streamlabs' AND r.amount>0
            ORDER BY r.created,r.rowid""", (uid, cutoff)):
        yield {
            'id':digest(item['event_key']), 'kind':'donation', 'quantity':float(item['quantity']),
            'currency':item['currency'], 'viewer':item['viewer'] or 'Anonymous', 'added':item['amount']}


def _cheers(db, uid, cutoff):
    for item in db.execute("""SELECT event_key,amount,CAST(json_extract(facts,'$.quantity') AS INTEGER) AS quantity
                             FROM event_receipts JOIN activity_ledger USING(user_id,event_key)
                             WHERE user_id=? AND event_receipts.created>? AND event_receipts.kind=?
                             ORDER BY activity_ledger.seq""", (uid, cutoff, CHEER)):
        yield {
            'id':digest(item['event_key']), 'kind':'bits', 'quantity':item['quantity'], 'added':item['amount']}


def _completed_sets(db, uid, cutoff):
    completed = db.execute('''
        SELECT r.id, c.done, c.target
        FROM broadcaster_rep_log l
        JOIN challenges c ON c.seq=l.challenge_seq AND c.user_id=l.user_id
        JOIN capture_runs r ON r.challenge_seq=c.seq AND r.user_id=l.user_id
        WHERE l.user_id=? AND l.recorded>? AND r.status='completed'
              AND c.target>0 AND c.done>=c.target
        GROUP BY r.id ORDER BY MAX(l.rowid)
    ''', (uid, cutoff))
    for run in completed:
        yield {
            'id': digest(run['id']), 'reps': run['done'], 'target': run['target']}


def _fries(db, uid, cutoff):
    fries = db.execute(
        'SELECT event_key AS id,viewer,removed,created FROM fries_alerts WHERE user_id=? AND created>?',
        (uid, cutoff),
    ).fetchone()
    if fries:
        return {**dict(fries), 'id': digest(fries['id'])}


def _latest_support(db, uid, cutoff):
    support = db.execute(
        "SELECT r.event_key, v.viewer, r.amount AS added, r.created FROM event_receipts r "
        "LEFT JOIN support_receipt_viewers v USING (user_id,event_key) "
        "WHERE r.user_id=? AND r.created>? AND r.amount>0 AND "
        "(r.kind LIKE 'channel.%' OR r.kind IN ('streamlabs','streamelements')) "
        "ORDER BY r.created DESC, r.event_key DESC LIMIT 1", (uid, cutoff),
    ).fetchone()
    if support:
        return {'id':digest(support['event_key']), 'viewer':support['viewer'],
                'added':support['added'], 'created':support['created']}


def _subscriptions(db, uid, cutoff, minimum_gifts):
    # A single SSE wakeup or poll can cover multiple subs and unrelated rewards.
    subscriptions = db.execute("""
        SELECT r.event_key, r.kind, a.viewer, r.amount,
               CAST(json_extract(l.facts,'$.quantity') AS INTEGER) AS quantity
        FROM event_receipts r JOIN event_activity a USING(user_id,event_key)
        JOIN activity_ledger l USING(user_id,event_key)
        WHERE r.user_id=? AND r.created>? AND (
            (r.kind IN (?,?) AND (r.amount>0 OR json_extract(l.facts,'$.subscription_alert')=1))
            OR (r.kind=? AND CAST(json_extract(l.facts,'$.quantity') AS INTEGER)>=?)
        )
        ORDER BY r.created, l.seq
    """, (uid, cutoff, SUBSCRIPTION, RESUBSCRIPTION, GIFT, minimum_gifts))
    kinds = {SUBSCRIPTION: 'sub', RESUBSCRIPTION: 'resub', GIFT: 'gift'}
    for sub in subscriptions:
        alert = {'id': digest(sub['event_key']), 'viewer': sub['viewer'],
                 'added': sub['amount'], 'kind': kinds[sub['kind']]}
        if sub['kind'] == GIFT:
            alert['quantity'] = sub['quantity']
        yield alert
