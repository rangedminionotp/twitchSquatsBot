"""Account, admission, credentials and session persistence."""
import json
import secrets
import time

from squat_capture.cloud import activity_audit
from squat_capture.cloud.rep_rules import ChallengeConflict
from squat_capture.cloud.token_hash import digest

SESSION_SECONDS = 12 * 60 * 60


class AccountRepository:
    def __init__(self, connection, cipher):
        self.connection = connection
        self.cipher = cipher

    def start_oauth(self, purpose='admin', *, session_binding=None, return_view=None):
        if purpose not in ('admin', 'viewer', 'events', 'rewards', 'setup', 'streamlabs', 'badges'):
            raise ValueError('Invalid OAuth purpose')
        if (purpose == 'streamlabs') != bool(session_binding):
            raise ValueError('Unexpected OAuth session binding')
        state, binding = secrets.token_urlsafe(32), session_binding or secrets.token_urlsafe(32)
        with self.connection() as db:
            db.execute('DELETE FROM oauth_states WHERE expires <= ?', (time.time(),))
            db.execute('INSERT INTO oauth_states(hash,binding,expires,purpose,return_view) VALUES (?, ?, ?, ?, ?)',
                       (digest(state), digest(binding), time.time() + 600, purpose, json.dumps(return_view)))
        return state, binding

    def consume_oauth(self, state, binding, *, streamlabs=False, with_view=False):
        if not state or not binding:
            return None
        with self.connection() as db:
            row = db.execute("DELETE FROM oauth_states WHERE hash=? AND binding=? AND expires>? "
                             "AND (purpose='streamlabs')=? RETURNING purpose,return_view",
                             (digest(state), digest(binding), time.time(), streamlabs)).fetchone()
            if row and with_view:
                return row['purpose'], json.loads(row['return_view'] or 'null')
            return row['purpose'] if row else None

    @staticmethod
    def _registration_open(db):
        return bool(db.execute('SELECT accepting FROM site_registration WHERE singleton=1').fetchone()[0])

    def registration_open(self):
        with self.connection() as db:
            return self._registration_open(db)

    def set_registration_open(self, enabled):
        with self.connection() as db:
            db.execute('UPDATE site_registration SET accepting=? WHERE singleton=1', (enabled,))

    def login(self, identity, tokens, role='admin', *, check_admission=None, preserve_scopes=()):
        uid, name = identity['user_id'], identity['login']
        if not isinstance(uid, str) or not uid.isdecimal() or not isinstance(name, str) or not name:
            raise ValueError('Invalid Twitch identity')
        if role not in ('admin', 'viewer'):
            raise ValueError('Invalid session role')
        # Viewers only need Twitch for one-time identity verification. Keep an
        # encrypted placeholder for old NOT NULL databases, but do not retain
        # their OAuth credentials or enroll them in background token workers.
        encrypted = self.cipher.encrypt(json.dumps(tokens if role == 'admin' else {}).encode())
        session, csrf = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
        with self.connection() as db:
            if role == 'admin':
                # Serialize admission with pauses and account deletion. A viewer-only
                # identity has never registered as a broadcaster.
                if check_admission or preserve_scopes:
                    db.execute('BEGIN IMMEDIATE')
                if check_admission:
                    row = db.execute('SELECT has_credentials FROM users WHERE id=?', (uid,)).fetchone()
                    check_admission(uid, registered=bool(row and row[0]), accepting=self._registration_open(db))
                # A routine identity login must not replace the same channel's
                # existing event grant with a token that can only identify it.
                if preserve_scopes and not tokens.get('scopes'):
                    row = db.execute('SELECT credentials FROM users JOIN auth_health ON user_id=id '
                                     "WHERE id=? AND has_credentials=1 AND state='connected'", (uid,)).fetchone()
                    if row:
                        previous = json.loads(self.cipher.decrypt(row[0]))
                        if previous.get('access_token') and set(preserve_scopes).intersection(previous.get('scopes') or []):
                            encrypted = row[0]
                db.execute('INSERT INTO users(id,login,credentials,has_credentials,onboarding_done) VALUES(?,?,?,1,0) '
                           'ON CONFLICT(id) DO UPDATE SET login=excluded.login,'
                           'credentials=excluded.credentials,'
                           'onboarding_done=CASE WHEN users.has_credentials=0 THEN 0 ELSE users.onboarding_done END,'
                           'has_credentials=1',
                           (uid, name, encrypted))
            else:
                db.execute('INSERT INTO users(id,login,credentials,has_credentials) VALUES(?,?,?,0) '
                           'ON CONFLICT(id) DO UPDATE SET login=excluded.login',
                           (uid, name, encrypted))
            if role == 'admin':
                db.execute('INSERT OR IGNORE INTO rules(user_id) VALUES(?)', (uid,))
            activity_audit.opening(db, uid)
            db.execute('DELETE FROM sessions WHERE expires <= ?', (time.time(),))
            if role == 'admin':
                db.execute('INSERT INTO auth_health VALUES(?,?,?) ON CONFLICT(user_id) '
                           'DO UPDATE SET state=excluded.state,checked=excluded.checked',
                           (uid,'connected',time.time()))
            # Browser sessions remain short; background token maintenance does
            # not extend browser login or recreate logged-out sessions.
            db.execute('INSERT INTO sessions(hash,user_id,csrf,expires,role) VALUES(?,?,?,?,?)',
                       (digest(session), uid, csrf, time.time() + SESSION_SECONDS, role))
        return session

    def credential_snapshot(self, uid):
        with self.connection() as db:
            row = db.execute('SELECT credentials,has_credentials FROM users WHERE id=?',(uid,)).fetchone()
            if not row:
                raise ValueError('Unknown user')
            if not row['has_credentials']:
                raise ValueError('User has no stored Twitch credentials')
            blob = row['credentials']
        return blob, json.loads(self.cipher.decrypt(blob))

    def credential_users(self):
        with self.connection() as db:
            return [row[0] for row in db.execute('SELECT id FROM users WHERE has_credentials=1')]

    def auth_health(self, uid):
        with self.connection() as db:
            row = db.execute('SELECT state,checked FROM auth_health WHERE user_id=?',(uid,)).fetchone()
            result = dict(row) if row else {'state':'checking','checked':0}
            if result['state'] == 'connected' and time.time() - result['checked'] > 3600:
                result['state'] = 'checking'
            return result

    def save_credentials_if_current(self, uid, previous, tokens, state):
        """CAS prevents an old refresh/revocation overwriting a newer login."""
        encrypted = self.cipher.encrypt(json.dumps(tokens).encode())
        with self.connection() as db:
            changed = db.execute('UPDATE users SET credentials=? WHERE id=? AND credentials=?',
                                 (encrypted,uid,previous)).rowcount
            if changed:
                db.execute('INSERT INTO auth_health VALUES(?,?,?) ON CONFLICT(user_id) '
                           'DO UPDATE SET state=excluded.state,checked=excluded.checked',
                           (uid,state,time.time()))
                if state == 'reconnect_required':
                    db.execute('DELETE FROM sessions WHERE user_id=?',(uid,))
            return bool(changed)

    def session(self, token):
        with self.connection() as db:
            row = db.execute('SELECT user_id,csrf,role FROM sessions WHERE hash=? AND expires>?',
                             (digest(token), time.time())).fetchone()
            return dict(row) if row else None

    def logout(self, token):
        with self.connection() as db:
            db.execute('DELETE FROM sessions WHERE hash=?', (digest(token),))

    def delete_account(self, uid):
        with self.connection(notify_uid=uid) as db:
            db.execute('BEGIN IMMEDIATE')
            if db.execute('SELECT 1 FROM subscriptions WHERE user_id=?',(uid,)).fetchone() or db.execute('SELECT 1 FROM listeners WHERE user_id=? AND enabled=1',(uid,)).fetchone():
                raise ValueError('Stop Twitch listening and wait for remote subscription cleanup before deletion.')
            tables={r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            for table in ('capture_commands','capture_runs','donation_settings','stream_state','stream_sessions','sessions','overlays','rules','event_receipts','challenges','auth_health','listeners'):
                if table in tables:db.execute(f'DELETE FROM {table} WHERE user_id=?',(uid,))
            db.execute('DELETE FROM users WHERE id=?',(uid,))

    def delete_viewer_data(self, uid, protected_owner_id=''):
        """Erase viewer participation while preserving any broadcaster account."""
        if uid == protected_owner_id:
            raise ValueError('The channel owner must manage their account from the broadcaster control panel.')
        with self.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            user = db.execute('SELECT has_credentials FROM users WHERE id=?',(uid,)).fetchone()
            if not user:
                raise ValueError('Unknown viewer')
            tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            if 'play_members' in tables:
                db.execute('DELETE FROM play_members WHERE viewer=?', (uid,))
                db.execute('DELETE FROM play_requests WHERE actor=? AND owner<>?', (uid,uid))
            if 'community_contributions' in tables and 'community_channels' in tables:
                totals = db.execute(
                    'SELECT owner_id,COALESCE(SUM(amount),0) AS amount FROM community_contributions '
                    'WHERE viewer_id=? AND revoked=0 GROUP BY owner_id',(uid,)).fetchall()
                for total in totals:
                    db.execute('UPDATE community_channels SET total=MAX(0,total-?) WHERE owner_id=?',
                               (total['amount'],total['owner_id']))
            for table in ('community_flags','community_viewer_daily','community_contributions','community_runs'):
                if table in tables:
                    db.execute(f'DELETE FROM {table} WHERE viewer_id=?',(uid,))
            db.execute("DELETE FROM sessions WHERE user_id=? AND role='viewer'",(uid,))
            if not user['has_credentials']:
                db.execute('DELETE FROM auth_health WHERE user_id=?',(uid,))
                db.execute('DELETE FROM users WHERE id=?',(uid,))

    def guide_state(self, uid):
        with self.connection() as db:
            row = db.execute('SELECT deferred, confirmed_overlay=hash, setup FROM channel_guide '
                             'LEFT JOIN overlays USING(user_id) WHERE user_id=?', (uid,)).fetchone()
            return {'setup':bool(row and row[2]), 'deferred':bool(row[0]) if row else None,
                    'overlay_confirmed':bool(row and row[1])}

    def guide(self, uid, action):
        if action not in ('next', 'later', 'resume'):
            raise ValueError()
        with self.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            if action == 'next':
                overlay = db.execute('SELECT hash FROM overlays WHERE user_id=?', (uid,)).fetchone()
                if not overlay:
                    raise ChallengeConflict('Create an overlay link in Streamlabs setup first.')
                db.execute('INSERT INTO channel_guide(user_id,confirmed_overlay) VALUES(?,?) '
                           'ON CONFLICT(user_id) DO UPDATE SET confirmed_overlay=excluded.confirmed_overlay, deferred=0, setup=0',
                           (uid, overlay[0]))
            else:
                db.execute('INSERT INTO channel_guide(user_id,deferred) VALUES(?,?) '
                           'ON CONFLICT(user_id) DO UPDATE SET deferred=excluded.deferred', (uid, action == 'later'))
        return {'action':action}

    def profile(self, uid, *, include_completion=False):
        with self.connection() as db:
            # Read the last finished set and lifetime count in the same snapshot,
            # even if an automatic next set has already replaced it.
            completion = """, (SELECT challenge_seq FROM capture_runs WHERE user_id=users.id
                               AND status='completed' ORDER BY rowid DESC LIMIT 1) AS last_completed_set,
                            (SELECT MAX(seq) FROM activity_ledger WHERE user_id=users.id AND kind='event') AS last_event,
                            (SELECT MAX(id) FROM subscription_credits WHERE user_id=users.id) AS last_credit""" if include_completion else ''
            row = db.execute('SELECT id,login,owed,lifetime,avatar_url' + completion + ' FROM users WHERE id=?', (uid,)).fetchone()
            if not row:
                raise ValueError('Unknown user')
            profile = dict(row)
            if include_completion:
                # Zero-value receipts and report-only credits can change reports at the same balance.
                # Keep database-wide sequence numbers private.
                profile['support_revision'] = digest(f"{uid}:{profile.pop('last_event')}:{profile.pop('last_credit')}")[:16]
            return profile

    def set_avatar(self, uid, url):
        with self.connection() as db:
            db.execute('UPDATE users SET avatar_url=? WHERE id=? AND has_credentials=1', (url, uid))

    def onboarding_pending(self, uid):
        with self.connection() as db:
            row = db.execute('SELECT onboarding_done FROM users WHERE id=?', (uid,)).fetchone()
            return bool(row and not row['onboarding_done'])

    def finish_onboarding(self, uid):
        with self.connection() as db:
            db.execute('UPDATE users SET onboarding_done=1 WHERE id=?', (uid,))
