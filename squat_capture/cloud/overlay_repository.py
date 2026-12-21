"""Stream sessions, private link management and consistent overlay snapshots."""
import secrets
import time

from squat_capture.cloud import overlay_studio, supporter_queries
from squat_capture.cloud.calendar_periods import calendar_starts
from squat_capture.cloud.events import CHEER, GIFT
from squat_capture.cloud.studio_publication import publication, live_bindings
from squat_capture.cloud.stream_recap import stream_start
from squat_capture.cloud.subscription_rules import SUBSCRIPTION, RESUBSCRIPTION
from squat_capture.cloud.token_hash import digest


class OverlayRepository:
    def __init__(self, connection, cipher, interactions):
        self.connection = connection
        self.cipher = cipher
        self.interactions = interactions

    def observe_stream(self, uid, stream):
        with self.connection(notify_uid=uid) as db:
            db.execute('BEGIN IMMEDIATE')
            if stream is not None:
                if stream.get('user_id') != uid or not isinstance(stream.get('id'),str) or not stream['id'] or not isinstance(stream.get('started_at'),str):
                    raise ValueError('Invalid stream identity')
                # A missed offline poll must not include the next stream. Cap the
                # unknown tail at the same live freshness window used for reps.
                start = stream_start(stream['started_at'])
                if start is not None:
                    db.execute("""UPDATE stream_sessions SET ended=MIN(?,(SELECT checked+120 FROM stream_state WHERE user_id=?))
                                  WHERE user_id=? AND ended IS NULL AND stream_id<>?
                                  AND stream_id=(SELECT stream_id FROM stream_state WHERE user_id=?)""",
                               (start, uid, uid, stream['id'], uid))
                db.execute('INSERT OR IGNORE INTO stream_sessions(user_id,stream_id,started) VALUES(?,?,?)',
                           (uid,stream['id'],stream['started_at']))
                db.execute('UPDATE stream_sessions SET ended=NULL WHERE user_id=? AND stream_id=? AND ended IS NOT NULL',
                           (uid, stream['id']))
                db.execute("INSERT INTO stream_state VALUES(?,?,'live',?) ON CONFLICT(user_id) DO UPDATE SET stream_id=excluded.stream_id,state='live',checked=excluded.checked",(uid,stream['id'],time.time()))
            else:
                now = time.time()
                db.execute('UPDATE stream_sessions SET ended=? WHERE rowid = ('
                           'SELECT rowid FROM stream_sessions WHERE user_id=? ORDER BY started DESC, rowid DESC LIMIT 1'
                           ') AND ended IS NULL', (now, uid))
                db.execute("INSERT INTO stream_state VALUES(?,NULL,'offline',?) ON CONFLICT(user_id) DO UPDATE SET state='offline',checked=excluded.checked",(uid,now))

    def stream_unavailable(self, uid):
        with self.connection(notify_uid=uid) as db:
            db.execute("INSERT INTO stream_state VALUES(?,NULL,'unavailable',?) ON CONFLICT(user_id) DO UPDATE SET state='unavailable',checked=excluded.checked",(uid,time.time()))

    def stream_summary(self, uid):
        with self.connection() as db:
            return self._stream_summary(db, uid)

    @staticmethod
    def _stream_summary(db, uid):
        row = db.execute("""SELECT s.state,s.checked,r.stream_id,r.started,r.ended,COALESCE(r.completed,0) AS completed
                            FROM stream_state s LEFT JOIN stream_sessions r
                            ON r.user_id=s.user_id AND r.stream_id=s.stream_id WHERE s.user_id=?""", (uid,)).fetchone()
        result = dict(row) if row else {'state':'checking','checked':0,'started':None,'completed':0,
                                        'stream_id':None,'ended':None}
        if time.time()-result['checked']>120:
            result['state']='checking'
        return result

    def rotate_overlay(self, uid):
        token = secrets.token_urlsafe(32)
        with self.connection(notify_uid=uid) as db:
            db.execute('INSERT INTO overlays(hash,user_id,encrypted_token) VALUES(?,?,?) '
                       'ON CONFLICT(user_id) DO UPDATE SET hash=excluded.hash,encrypted_token=excluded.encrypted_token',
                       (digest(token), uid, self.cipher.encrypt(token.encode())))
        return token

    def overlay_hash(self, uid):
        with self.connection() as db:
            row = db.execute('SELECT hash FROM overlays WHERE user_id=?', (uid,)).fetchone()
            return row['hash'] if row else None

    def overlay_owner(self, token):
        with self.connection() as db:
            row = db.execute('SELECT user_id FROM overlays WHERE hash=?', (digest(token),)).fetchone()
            return row['user_id'] if row else None

    def overlay_link(self, uid, origin):
        with self.connection() as db:
            row = db.execute('SELECT encrypted_token FROM overlays WHERE user_id=?', (uid,)).fetchone()
        if row is None:
            return {'url': None, 'legacy': False}
        if row['encrypted_token'] is None:
            return {'url': None, 'legacy': True}
        return {'url': origin + '/overlay/' + self.cipher.decrypt(row['encrypted_token']).decode(),
                'legacy': False}

    @staticmethod
    def read_overlay_animation(db, uid):
        row = db.execute('SELECT animation FROM overlay_preferences WHERE user_id=?', (uid,)).fetchone()
        return row['animation'] if row else 'both'

    def overlay_animation(self, uid):
        with self.connection() as db:
            return self.read_overlay_animation(db, uid)

    @staticmethod
    def write_overlay_animation(db, uid, animation):
        if animation not in ('both', 'surprise', 'fries', 'off'):
            raise ValueError('Invalid overlay animation')
        db.execute('INSERT INTO overlay_preferences(user_id,animation) VALUES(?,?) ON CONFLICT(user_id) '
                   'DO UPDATE SET animation=excluded.animation', (uid, animation))

    def save_overlay_animation(self, uid, animation):
        with self.connection(notify_uid=uid) as db:
            self.write_overlay_animation(db, uid, animation)
        return animation

    def overlay(self, token, include_stream=False, include_challenge=False, *, access=None):
        return self._overlay_snapshot('SELECT users.id,owed,lifetime FROM users JOIN overlays ON users.id=overlays.user_id '
                                      'WHERE overlays.hash=?', digest(token), include_stream, include_challenge, access)

    def broadcaster_overlay(self, uid, *, access=None):
        """Read the signed-in broadcaster's overlay without issuing a Browser Source token."""
        return self._overlay_snapshot('SELECT id,owed,lifetime FROM users WHERE id=?', uid,
                                      include_stream=True, include_challenge=True, access=access)

    def _overlay_snapshot(self, query, key, include_stream, include_challenge, access):
        with self.connection() as db:
            # Read totals, progress and rankings from one committed snapshot.
            db.execute('BEGIN')
            row = db.execute(query, (key,)).fetchone()
            if not row:
                return None
            result = {'owed':row['owed'],'lifetime':row['lifetime']}
            if include_stream:
                summary = self._stream_summary(db, row['id'])
                result['stream'] = {key:summary[key] for key in ('state','completed')}
                if include_challenge:
                    period = summary if summary['state'] == 'live' else db.execute(
                        'SELECT started,completed,ended FROM stream_sessions WHERE user_id=? '
                        'ORDER BY started DESC,rowid DESC LIMIT 1', (row['id'],)
                    ).fetchone()
                    if period and summary['state'] != 'live':
                        result['stream']['last_completed'] = period['completed']
                    if period and period['started']:
                        result['stream'].update(supporter_queries.stream_debt_totals(db, row['id'], dict(period)))
                    result['supporters'] = supporter_queries.stream_supporters(db, row['id'], dict(period)) if period else []
                    latest = supporter_queries.latest_supporter(db, row['id'])
                    if latest:
                        result['latest_supporter'] = latest
                    zone = db.execute('SELECT timezone FROM broadcaster_rep_limits WHERE user_id=?', (row['id'],)).fetchone()
                    now = time.time()
                    starts = calendar_starts(now, zone['timezone'] if zone else None)
                    result['supporter_periods'] = {
                        key: supporter_queries.supporters_between(db, row['id'], starts[key], now)
                        for key in ('weekly', 'monthly')
                    }
                    result['completed_periods'] = dict(db.execute('''
                        SELECT COALESCE(SUM(CASE WHEN recorded>=:today THEN reps END),0) AS today,
                               COALESCE(SUM(CASE WHEN recorded>=:weekly THEN reps END),0) AS weekly,
                               COALESCE(SUM(CASE WHEN recorded>=:monthly THEN reps END),0) AS monthly
                        FROM broadcaster_rep_log WHERE user_id=:uid AND recorded BETWEEN :earliest AND :now
                    ''', {**starts, 'uid': row['id'], 'earliest': min(starts.values()), 'now': now}).fetchone())
            if include_challenge:
                pro = (access or overlay_studio.ProAccess()).plan(db, row['id'])['pro']
                theme = overlay_studio.read_theme(db, row['id'], pro=pro)
                if theme != overlay_studio.DEFAULT_THEME:
                    result['theme'] = theme
                challenge = db.execute(
                    "SELECT r.status,c.done,c.target FROM capture_runs r JOIN challenges c ON c.seq=r.challenge_seq "
                    "WHERE r.user_id=? AND r.status IN ('active','paused')",
                    (row['id'],),
                ).fetchone()
                result['challenge'] = dict(challenge) if challenge else None
                interaction = self.interactions.overlay(db, row['id'])
                if interaction:
                    result['interaction'] = interaction
                cutoff = time.time() - 6
                # A new set can already be active by the time SSE wakes up. Read
                # confirmed completions in the same transaction as lifetime reps.
                doc = theme.get('template')
                triggers = {r['trigger']['type'] for r in doc['rules'] if r['enabled']} if doc else set()
                revision, bindings = publication(db, row['id'])
                if revision:
                    result['studio_revision'] = revision
                if doc:
                    active = live_bindings(theme, bindings)
                    if active:
                        for item in db.execute('SELECT s.event_key,s.slot,COALESCE(r.amount,0) AS amount '
                                               'FROM studio_redemptions s LEFT JOIN event_receipts r USING(user_id,event_key) '
                                               'WHERE s.user_id=? AND s.revision=? AND s.created>? ORDER BY s.created',
                                               (row['id'], revision, cutoff)):
                            if item['slot'] in active:
                                result.setdefault('signals', []).append({
                                    'id':digest(item['event_key']), 'kind':'points', 'quantity':1,
                                    'slotId':item['slot'], 'added':item['amount']})
                if 'donation' in triggers:
                    for item in db.execute("""SELECT r.event_key, r.amount, d.quantity, d.currency, v.viewer
                            FROM event_receipts r JOIN support_receipt_details d USING(user_id,event_key)
                            LEFT JOIN support_receipt_viewers v USING(user_id,event_key)
                            WHERE r.user_id=? AND r.created>? AND r.kind='streamlabs' AND r.amount>0
                            ORDER BY r.created,r.rowid""", (row['id'], cutoff)):
                        result.setdefault('signals', []).append({
                            'id':digest(item['event_key']), 'kind':'donation', 'quantity':float(item['quantity']),
                            'currency':item['currency'], 'viewer':item['viewer'] or 'Anonymous', 'added':item['amount']})
                if 'bits' in triggers:
                    for item in db.execute("""SELECT event_key,amount,CAST(json_extract(facts,'$.quantity') AS INTEGER)
                                             FROM event_receipts JOIN activity_ledger USING(user_id,event_key)
                                             WHERE user_id=? AND event_receipts.created>? AND event_receipts.kind=?
                                             ORDER BY activity_ledger.seq""", (row['id'], cutoff, CHEER)):
                        result.setdefault('signals', []).append({
                            'id':digest(item[0]), 'kind':'bits', 'quantity':item[2], 'added':item[1]})
                if 'set' in triggers or theme.get('setAnimations') and theme.get('mascot', True):
                    completed = db.execute('''
                        SELECT r.id, c.done, c.target
                        FROM broadcaster_rep_log l
                        JOIN challenges c ON c.seq=l.challenge_seq AND c.user_id=l.user_id
                        JOIN capture_runs r ON r.challenge_seq=c.seq AND r.user_id=l.user_id
                        WHERE l.user_id=? AND l.recorded>? AND r.status='completed'
                              AND c.target>0 AND c.done>=c.target
                        GROUP BY r.id ORDER BY MAX(l.rowid)
                    ''', (row['id'], cutoff))
                    for run in completed:
                        result.setdefault('completed_sets', []).append({
                            'id': digest(run['id']), 'reps': run['done'], 'target': run['target']})
                result['animation'] = self.read_overlay_animation(db, row['id'])
                fries = db.execute(
                    'SELECT event_key AS id,viewer,removed,created FROM fries_alerts WHERE user_id=? AND created>?',
                    (row['id'], cutoff),
                ).fetchone()
                if fries:
                    result['fries'] = {**dict(fries), 'id': digest(fries['id'])}
                support = db.execute(
                    "SELECT r.event_key, v.viewer, r.amount AS added, r.created FROM event_receipts r "
                    "LEFT JOIN support_receipt_viewers v USING (user_id,event_key) "
                    "WHERE r.user_id=? AND r.created>? AND r.amount>0 AND "
                    "(r.kind LIKE 'channel.%' OR r.kind IN ('streamlabs','streamelements')) "
                    "ORDER BY r.created DESC, r.event_key DESC LIMIT 1", (row['id'], cutoff),
                ).fetchone()
                if support:
                    result['support'] = {'id':digest(support['event_key']), 'viewer':support['viewer'],
                                         'added':support['added'], 'created':support['created']}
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
                """, (row['id'], cutoff, SUBSCRIPTION, RESUBSCRIPTION, GIFT, 1 if 'gift' in triggers else 5))
                kinds = {SUBSCRIPTION: 'sub', RESUBSCRIPTION: 'resub', GIFT: 'gift'}
                for sub in subscriptions:
                    alert = {'id': digest(sub['event_key']), 'viewer': sub['viewer'],
                             'added': sub['amount'], 'kind': kinds[sub['kind']]}
                    if sub['kind'] == GIFT:
                        alert['quantity'] = sub['quantity']
                    result.setdefault('subscriptions', []).append(alert)
            return result
