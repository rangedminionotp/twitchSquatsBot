"""Transactional tenant storage with hashed token lookups and encrypted overlay recovery."""
import hashlib
import json
import secrets
import sqlite3
import time
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path

from cryptography.fernet import Fernet
from squat_capture.cloud import activity_audit
from squat_capture.cloud.activity import record_twitch
from squat_capture.cloud.challenges import install_capture
from squat_capture.cloud.debt_rules import (RULE_SWITCHES, UNIT_FIELDS, DebtChange, advance_batch,
                                            batch_kind, event_change, validated_rules)
from squat_capture.cloud.events import debt_notification
from squat_capture.cloud.interaction_challenges import InteractionChallenges
from squat_capture.cloud.calendar_periods import calendar_starts
from squat_capture.cloud.overlay_updates import OverlayUpdates
from squat_capture.cloud.rep_rules import ChallengeConflict, local_day_bounds
from squat_capture.cloud.subscription_rules import SUBSCRIPTION_PAIR_WINDOW_SECONDS, counterpart_kind
from squat_capture.cloud.supporter_details import support_detail, total_support_details
from squat_capture.squat_rates import MAX_OWED

SESSION_SECONDS = 12 * 60 * 60


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


class Store:
    def check_health(self):
        with self.connection() as db:
            db.execute('SELECT 1')

    def __init__(self, path, encryption_key):
        self.overlay_updates = OverlayUpdates()
        self.cipher = Fernet(encryption_key)
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.connection() as db:
            db.executescript('''
                CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY, login TEXT NOT NULL, credentials BLOB NOT NULL,
                    owed INTEGER NOT NULL DEFAULT 0, lifetime INTEGER NOT NULL DEFAULT 0,
                    has_credentials INTEGER NOT NULL DEFAULT 1);
                CREATE TABLE IF NOT EXISTS site_registration (
                    singleton INTEGER PRIMARY KEY CHECK(singleton=1),
                    accepting INTEGER NOT NULL CHECK(accepting IN (0,1)));
                INSERT OR IGNORE INTO site_registration VALUES(1,1);
                CREATE TABLE IF NOT EXISTS sessions (
                    hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
                    csrf TEXT NOT NULL, expires REAL NOT NULL,
                    role TEXT NOT NULL DEFAULT 'admin');
                CREATE TABLE IF NOT EXISTS oauth_states (
                    hash TEXT PRIMARY KEY, binding TEXT NOT NULL, expires REAL NOT NULL,
                    purpose TEXT NOT NULL DEFAULT 'admin');
                CREATE TABLE IF NOT EXISTS overlays (
                    hash TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE REFERENCES users(id));
                CREATE TABLE IF NOT EXISTS leaderboard_links (
                    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                    public_id TEXT NOT NULL UNIQUE);
                CREATE TABLE IF NOT EXISTS overlay_preferences (
                    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                    animation TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS rules (
                    user_id TEXT PRIMARY KEY REFERENCES users(id),
                    reward_id TEXT NOT NULL DEFAULT '', reward_reps INTEGER NOT NULL DEFAULT 10,
                    sub_reps INTEGER NOT NULL DEFAULT 5, gift_reps INTEGER NOT NULL DEFAULT 5,
                    bits_unit INTEGER NOT NULL DEFAULT 500, bits_reps INTEGER NOT NULL DEFAULT 10,
                    bits_bundle_unit INTEGER NOT NULL DEFAULT 1000,
                    bits_bundle_reps INTEGER NOT NULL DEFAULT 30);
                CREATE TABLE IF NOT EXISTS event_receipts (
                    user_id TEXT NOT NULL REFERENCES users(id), event_key TEXT NOT NULL,
                    kind TEXT NOT NULL, amount INTEGER NOT NULL, created REAL NOT NULL,
                    PRIMARY KEY(user_id,event_key));
                CREATE TABLE IF NOT EXISTS support_receipt_viewers (
                    user_id TEXT NOT NULL, event_key TEXT NOT NULL,
                    viewer_key TEXT NOT NULL, viewer TEXT NOT NULL,
                    PRIMARY KEY(user_id,event_key),
                    FOREIGN KEY(user_id,event_key) REFERENCES event_receipts(user_id,event_key) ON DELETE CASCADE);
                CREATE INDEX IF NOT EXISTS event_receipts_by_time ON event_receipts(user_id,created);
                CREATE TABLE IF NOT EXISTS event_activity (
                    user_id TEXT NOT NULL, event_key TEXT NOT NULL, viewer TEXT,
                    label TEXT NOT NULL, explanation TEXT NOT NULL,
                    PRIMARY KEY(user_id,event_key),
                    FOREIGN KEY(user_id,event_key) REFERENCES event_receipts(user_id,event_key) ON DELETE CASCADE);
                CREATE TABLE IF NOT EXISTS support_receipt_details (
                    user_id TEXT NOT NULL, event_key TEXT NOT NULL, quantity TEXT NOT NULL, currency TEXT,
                    PRIMARY KEY(user_id,event_key),
                    FOREIGN KEY(user_id,event_key) REFERENCES event_receipts(user_id,event_key) ON DELETE CASCADE);
                CREATE TABLE IF NOT EXISTS subscription_notices (
                    user_id TEXT NOT NULL, event_key TEXT NOT NULL, kind TEXT NOT NULL,
                    viewer_id TEXT NOT NULL, tier TEXT NOT NULL, notified_at REAL NOT NULL,
                    paired INTEGER NOT NULL DEFAULT 0,
                    PRIMARY KEY(user_id,event_key),
                    FOREIGN KEY(user_id,event_key) REFERENCES event_receipts(user_id,event_key) ON DELETE CASCADE);
                CREATE INDEX IF NOT EXISTS subscription_counterparts
                    ON subscription_notices(user_id,viewer_id,tier,kind,paired,notified_at);
                CREATE TABLE IF NOT EXISTS fries_alerts (
                    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                    event_key TEXT NOT NULL, viewer TEXT NOT NULL,
                    removed INTEGER NOT NULL, created REAL NOT NULL);
                CREATE TABLE IF NOT EXISTS point_redemption_usage (
                    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    viewer_id TEXT NOT NULL, redeemed_at REAL NOT NULL);
                CREATE INDEX IF NOT EXISTS point_redemption_usage_by_viewer
                    ON point_redemption_usage(user_id, viewer_id, redeemed_at);
                CREATE TABLE IF NOT EXISTS reward_batches (
                    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    kind TEXT NOT NULL, progress INTEGER NOT NULL, PRIMARY KEY(user_id,kind));
                CREATE TABLE IF NOT EXISTS broadcaster_rep_limits (
                    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                    rep_limit INTEGER NOT NULL, timezone TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS challenges (
                    seq INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL REFERENCES users(id),
                    event_key TEXT NOT NULL, viewer TEXT NOT NULL, target INTEGER NOT NULL,
                    done INTEGER NOT NULL DEFAULT 0, UNIQUE(user_id,event_key));
                CREATE TABLE IF NOT EXISTS auth_health (
                    user_id TEXT PRIMARY KEY REFERENCES users(id), state TEXT NOT NULL,
                    checked REAL NOT NULL DEFAULT 0);
                CREATE TABLE IF NOT EXISTS listeners (
                    user_id TEXT PRIMARY KEY REFERENCES users(id), enabled INTEGER NOT NULL DEFAULT 0,
                    message TEXT NOT NULL DEFAULT 'disabled', checked REAL NOT NULL DEFAULT 0);
                CREATE TABLE IF NOT EXISTS subscriptions (
                    user_id TEXT NOT NULL REFERENCES users(id), kind TEXT NOT NULL,
                    remote_id TEXT NOT NULL DEFAULT '', callback TEXT NOT NULL,
                    status TEXT NOT NULL, updated REAL NOT NULL,
                    PRIMARY KEY(user_id,kind));
                CREATE TABLE IF NOT EXISTS stream_sessions (
                    user_id TEXT NOT NULL REFERENCES users(id), stream_id TEXT NOT NULL,
                    started TEXT NOT NULL, completed INTEGER NOT NULL DEFAULT 0,
                    PRIMARY KEY(user_id,stream_id));
                CREATE TABLE IF NOT EXISTS stream_state (
                    user_id TEXT PRIMARY KEY REFERENCES users(id), stream_id TEXT,
                    state TEXT NOT NULL, checked REAL NOT NULL);
            ''')
            if 'ended' not in {row['name'] for row in db.execute('PRAGMA table_info(stream_sessions)')}:
                db.execute('ALTER TABLE stream_sessions ADD COLUMN ended REAL')
            overlay_columns = {row['name'] for row in db.execute('PRAGMA table_info(overlays)')}
            if 'encrypted_token' not in overlay_columns:
                db.execute('ALTER TABLE overlays ADD COLUMN encrypted_token BLOB')
            # Additive migration: existing tenants retain their single-rate rule.
            activity_columns = {row['name'] for row in db.execute('PRAGMA table_info(event_activity)')}
            for field in ('twitch_id', 'reward_kind', 'restored_from'):
                if field not in activity_columns:
                    db.execute(f'ALTER TABLE event_activity ADD COLUMN {field} TEXT')
            columns = {row['name'] for row in db.execute('PRAGMA table_info(rules)')}
            if 'bits_bundle_unit' not in columns:
                db.execute('ALTER TABLE rules ADD COLUMN bits_bundle_unit INTEGER NOT NULL DEFAULT 1000')
            if 'bits_bundle_reps' not in columns:
                db.execute('ALTER TABLE rules ADD COLUMN bits_bundle_reps INTEGER NOT NULL DEFAULT 0')
            if 'trigger_mode' not in columns:
                db.execute("ALTER TABLE rules ADD COLUMN trigger_mode TEXT NOT NULL DEFAULT 'legacy'")
            if 'fries_reward_id' not in columns:
                db.execute("ALTER TABLE rules ADD COLUMN fries_reward_id TEXT NOT NULL DEFAULT ''")
            if 'fries_reps' not in columns:
                db.execute('ALTER TABLE rules ADD COLUMN fries_reps INTEGER NOT NULL DEFAULT 1')
            if 'reward_daily_limit' not in columns:
                db.execute('ALTER TABLE rules ADD COLUMN reward_daily_limit INTEGER NOT NULL DEFAULT 0')
            for key in RULE_SWITCHES:
                if key not in columns:
                    db.execute(f'ALTER TABLE rules ADD COLUMN {key} INTEGER NOT NULL DEFAULT 1')
            for key in UNIT_FIELDS:
                if key not in columns:
                    db.execute(f'ALTER TABLE rules ADD COLUMN {key} INTEGER NOT NULL DEFAULT 1')
            if 'bonuses' not in columns:
                db.execute("ALTER TABLE rules ADD COLUMN bonuses TEXT NOT NULL DEFAULT '[]'")
            session_columns = {row['name'] for row in db.execute('PRAGMA table_info(sessions)')}
            if 'role' not in session_columns:
                db.execute("ALTER TABLE sessions ADD COLUMN role TEXT NOT NULL DEFAULT 'admin'")
            oauth_columns = {row['name'] for row in db.execute('PRAGMA table_info(oauth_states)')}
            if 'purpose' not in oauth_columns:
                db.execute("ALTER TABLE oauth_states ADD COLUMN purpose TEXT NOT NULL DEFAULT 'admin'")
            user_columns = {row['name'] for row in db.execute('PRAGMA table_info(users)')}
            if 'avatar_url' not in user_columns:
                db.execute("ALTER TABLE users ADD COLUMN avatar_url TEXT NOT NULL DEFAULT ''")
            if 'onboarding_done' not in user_columns:
                db.execute('ALTER TABLE users ADD COLUMN onboarding_done INTEGER NOT NULL DEFAULT 1')
            if 'has_credentials' not in user_columns:
                # Accounts created before this migration were operator accounts
                # and already have a stored Twitch credential bundle.
                db.execute('ALTER TABLE users ADD COLUMN has_credentials INTEGER NOT NULL DEFAULT 1')

            db.execute("""CREATE TABLE IF NOT EXISTS channel_guide (
                user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                confirmed_overlay TEXT, deferred INTEGER NOT NULL DEFAULT 0, setup INTEGER NOT NULL DEFAULT 0)""")
            install_capture(db)
            activity_audit.install(db)
        self.interactions = InteractionChallenges(self.connection)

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
        finally:
            db.close()

    def start_oauth(self, purpose='admin', *, session_binding=None):
        if purpose not in ('admin', 'viewer', 'events', 'rewards', 'streamlabs', 'setup'):
            raise ValueError('Invalid OAuth purpose')
        if (purpose == 'streamlabs') != bool(session_binding):
            raise ValueError('Unexpected OAuth session binding')
        state, binding = secrets.token_urlsafe(32), session_binding or secrets.token_urlsafe(32)
        with self.connection() as db:
            db.execute('DELETE FROM oauth_states WHERE expires <= ?', (time.time(),))
            db.execute('INSERT INTO oauth_states(hash,binding,expires,purpose) VALUES (?, ?, ?, ?)',
                       (digest(state), digest(binding), time.time() + 600, purpose))
        return state, binding

    def consume_oauth(self, state, binding, *, streamlabs=False):
        if not state or not binding:
            return None
        with self.connection() as db:
            row = db.execute("DELETE FROM oauth_states WHERE hash=? AND binding=? AND expires>? "
                             "AND (purpose='streamlabs')=? RETURNING purpose",
                             (digest(state), digest(binding), time.time(), streamlabs)).fetchone()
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

    def listener(self, uid):
        with self.connection() as db:
            row = db.execute('SELECT enabled,message,checked FROM listeners WHERE user_id=?',(uid,)).fetchone()
            result = dict(row) if row else {'enabled':0,'message':'disabled','checked':0}
            result['subscriptions'] = [dict(r) for r in db.execute('SELECT kind,status,updated FROM subscriptions WHERE user_id=? ORDER BY kind',(uid,))]
            return result

    def enable_listener(self, uid, enabled):
        if type(enabled) is not bool:
            raise ValueError('Expected boolean')
        with self.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            if not enabled:
                db.execute("""UPDATE channel_guide SET setup=1 WHERE user_id=? AND confirmed_overlay=(
                    SELECT hash FROM overlays JOIN listeners USING(user_id)
                    WHERE user_id=? AND enabled=1 AND message='listening')""", (uid,uid))
            pending = db.execute('SELECT 1 FROM subscriptions WHERE user_id=? LIMIT 1',(uid,)).fetchone()
            db.execute('INSERT INTO listeners(user_id,enabled,message) VALUES(?,?,?) '
                       'ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled,message=excluded.message',
                       (uid,int(enabled),'sync_pending' if enabled else 'stopping' if pending else 'disabled'))

    def listener_message(self, uid, message):
        with self.connection() as db:
            db.execute('INSERT INTO listeners(user_id,message,checked) VALUES(?,?,?) '
                       'ON CONFLICT(user_id) DO UPDATE SET message=excluded.message,checked=excluded.checked',
                       (uid,message,time.time()))

    def subscriptions(self, uid):
        with self.connection() as db:
            return [dict(row) for row in db.execute('SELECT * FROM subscriptions WHERE user_id=?',(uid,))]

    def expect_subscription(self, uid, kind, callback):
        with self.connection() as db:
            db.execute('INSERT OR IGNORE INTO subscriptions VALUES(?,?,?,?,?,?)',
                       (uid,kind,'',callback,'creating',time.time()))

    def save_subscription(self, uid, kind, remote_id, status):
        with self.connection() as db:
            # A verification callback may arrive before the create response.
            # Never replace its newer enabled state with pending from create.
            db.execute("UPDATE subscriptions SET remote_id=?,status=CASE WHEN status='revoked' THEN status WHEN status=? AND ?=? "
                       'THEN status ELSE ? END,updated=? WHERE user_id=? AND kind=? AND (remote_id=? OR remote_id=?)',
                       (remote_id,'enabled',status,'webhook_callback_verification_pending',status,time.time(),uid,kind,'',remote_id))

    def forget_subscription(self, uid, kind):
        with self.connection() as db:
            db.execute('DELETE FROM subscriptions WHERE user_id=? AND kind=?',(uid,kind))

    def accept_subscription(self, sub, message_type):
        uid, kind, remote = sub['condition']['broadcaster_user_id'], sub['type'], sub['id']
        if not isinstance(remote,str) or not remote:
            return False
        with self.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute('SELECT * FROM subscriptions WHERE user_id=? AND kind=?',(uid,kind)).fetchone()
            preference = db.execute('SELECT enabled FROM listeners WHERE user_id=?',(uid,)).fetchone()
            if not row or row['callback'] != sub['transport'].get('callback'):
                return False
            if row['remote_id'] and row['remote_id'] != remote:
                return False
            if message_type == 'revocation':
                if row['remote_id'] != remote:
                    return False
                db.execute('UPDATE subscriptions SET status=?,updated=? WHERE user_id=? AND kind=?',
                           ('revoked',time.time(),uid,kind))
                db.execute('UPDATE listeners SET message=? WHERE user_id=?',('subscription_revoked',uid))
                return True
            if not preference or not preference['enabled'] or row['status'] == 'revoked':
                return False
            auth = db.execute('SELECT state FROM auth_health WHERE user_id=?',(uid,)).fetchone()
            if auth and auth['state'] == 'reconnect_required':
                return False
            if message_type == 'webhook_callback_verification':
                db.execute('UPDATE subscriptions SET remote_id=?,status=?,updated=? WHERE user_id=? AND kind=?',
                           (remote,'enabled',time.time(),uid,kind))
                return True
            return row['remote_id'] == remote and row['status'] == 'enabled'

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
                               AND status='completed' ORDER BY rowid DESC LIMIT 1) AS last_completed_set""" if include_completion else ''
            row = db.execute('SELECT id,login,owed,lifetime,avatar_url' + completion + ' FROM users WHERE id=?', (uid,)).fetchone()
            if not row:
                raise ValueError('Unknown user')
            return dict(row)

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

    def observe_stream(self, uid, stream):
        with self.connection(notify_uid=uid) as db:
            db.execute('BEGIN IMMEDIATE')
            if stream is not None:
                if stream.get('user_id') != uid or not isinstance(stream.get('id'),str) or not stream['id'] or not isinstance(stream.get('started_at'),str):
                    raise ValueError('Invalid stream identity')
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
        row = db.execute('SELECT s.state,s.checked,r.started,COALESCE(r.completed,0) AS completed FROM stream_state s LEFT JOIN stream_sessions r ON r.user_id=s.user_id AND r.stream_id=s.stream_id WHERE s.user_id=?',(uid,)).fetchone()
        result = dict(row) if row else {'state':'checking','checked':0,'started':None,'completed':0}
        if time.time()-result['checked']>120:
            result['state']='checking'
        return result

    def set_owed(self, uid, value):
        if type(value) is not int or not 0 <= value <= 1000000000:
            raise ValueError('Owed must be a whole number between 0 and 1000000000')
        with self.connection(notify_uid=uid) as db:
            db.execute('BEGIN IMMEDIATE')
            activity_audit.adjustment(db, uid, value)
            db.execute('UPDATE users SET owed=? WHERE id=?', (value, uid))
        return self.profile(uid)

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

    def save_overlay_animation(self, uid, animation):
        if animation not in ('both', 'surprise', 'fries', 'off'):
            raise ValueError('Invalid overlay animation')
        with self.connection(notify_uid=uid) as db:
            db.execute('INSERT INTO overlay_preferences VALUES(?,?) ON CONFLICT(user_id) '
                       'DO UPDATE SET animation=excluded.animation', (uid, animation))
        return animation

    def overlay(self, token, include_stream=False, include_challenge=False):
        return self._overlay_snapshot('SELECT users.id,owed,lifetime FROM users JOIN overlays ON users.id=overlays.user_id '
                                      'WHERE overlays.hash=?', digest(token), include_stream, include_challenge)

    def broadcaster_overlay(self, uid):
        """Read the signed-in broadcaster's overlay without issuing a Browser Source token."""
        return self._overlay_snapshot('SELECT id,owed,lifetime FROM users WHERE id=?', uid,
                                      include_stream=True, include_challenge=True)

    def _overlay_snapshot(self, query, key, include_stream, include_challenge):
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
                        result['stream'].update(self.stream_debt_totals(db, row['id'], dict(period)))
                    result['supporters'] = self.stream_supporters(db, row['id'], dict(period)) if period else []
                    latest = self.latest_supporter(db, row['id'])
                    if latest:
                        result['latest_supporter'] = latest
                    zone = db.execute('SELECT timezone FROM broadcaster_rep_limits WHERE user_id=?', (row['id'],)).fetchone()
                    now = time.time()
                    starts = calendar_starts(now, zone['timezone'] if zone else None)
                    result['supporter_periods'] = {
                        key: self.supporters_between(db, row['id'], starts[key], now)
                        for key in ('weekly', 'monthly')
                    }
                    result['completed_periods'] = dict(db.execute('''
                        SELECT COALESCE(SUM(CASE WHEN recorded>=:today THEN reps END),0) AS today,
                               COALESCE(SUM(CASE WHEN recorded>=:weekly THEN reps END),0) AS weekly,
                               COALESCE(SUM(CASE WHEN recorded>=:monthly THEN reps END),0) AS monthly
                        FROM broadcaster_rep_log WHERE user_id=:uid AND recorded BETWEEN :earliest AND :now
                    ''', {**starts, 'uid': row['id'], 'earliest': min(starts.values()), 'now': now}).fetchone())
            if include_challenge:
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
            return result

    @staticmethod
    def latest_supporter(db, uid):
        row = db.execute('''
            SELECT v.viewer, r.amount AS added, r.kind, d.quantity, d.currency
            FROM event_receipts r JOIN support_receipt_viewers v USING (user_id,event_key)
            LEFT JOIN support_receipt_details d USING (user_id,event_key)
            WHERE r.user_id=? AND r.amount>0 AND r.kind NOT LIKE 'channel.channel_points_%'
            ORDER BY r.created DESC, r.event_key DESC LIMIT 1
        ''', (uid,)).fetchone()
        if not row:
            return None
        result = {'viewer': row['viewer'], 'added': row['added']}
        if detail := support_detail(row):
            result['support'] = detail
        return result

    @staticmethod
    def stream_debt_totals(db, uid, period):
        start = datetime.fromisoformat(period['started']).timestamp()
        end = period.get('ended') or time.time()
        return dict(db.execute('''
            SELECT COALESCE(SUM(CASE WHEN amount > 0 THEN amount END),0) AS added,
                   COALESCE(SUM(CASE WHEN amount < 0 THEN -amount END),0) AS removed
            FROM event_receipts WHERE user_id=? AND created BETWEEN ? AND ?
        ''', (uid, start, end)).fetchone())

    @staticmethod
    def stream_supporters(db, uid, stream):
        if not stream['started']:
            return []
        started = datetime.fromisoformat(stream['started']).timestamp()
        return Store.supporters_between(db, uid, started, stream.get('ended') or time.time())

    @staticmethod
    def supporters_between(db, uid, started, ended):
        return [leader for _, _, leader in Store.ranked_supporters(db, uid, started, ended)]

    @staticmethod
    def ranked_supporters(db, uid, started, ended):
        rows = db.execute('''
            WITH ranked AS (
                SELECT v.viewer_key, v.viewer, r.amount, r.kind, r.event_key,
                       ROW_NUMBER() OVER (PARTITION BY v.viewer_key ORDER BY r.created DESC, r.event_key DESC) AS latest
                FROM event_receipts r JOIN support_receipt_viewers v USING (user_id,event_key)
                WHERE r.user_id=? AND r.created BETWEEN ? AND ?
                  AND r.amount>0 AND r.kind NOT LIKE 'channel.channel_points_%'
            ), leaders AS (
                SELECT viewer_key, MAX(CASE WHEN latest=1 THEN viewer END) AS viewer, SUM(amount) AS added
                FROM ranked GROUP BY viewer_key ORDER BY added DESC, viewer COLLATE NOCASE, viewer_key LIMIT 3
            )
            SELECT l.viewer_key, l.viewer, l.added, r.kind, d.quantity, d.currency
            FROM leaders l JOIN ranked r USING (viewer_key)
            LEFT JOIN support_receipt_details d ON d.user_id=? AND d.event_key=r.event_key
            ORDER BY l.added DESC, l.viewer COLLATE NOCASE, l.viewer_key
        ''', (uid, started, ended, uid))
        leaders = {}
        for row in rows:
            leader, details = leaders.setdefault(row['viewer_key'], ({'viewer': row['viewer'], 'added': row['added']}, []))
            details.append(row)
        return [(key, details[0]['kind'], {**leader, 'contributions': total_support_details(details)})
                for key, (leader, details) in leaders.items()]

    @staticmethod
    def record_support_viewer(db, uid, event_key, viewer, viewer_id=None):
        if not isinstance(viewer, str) or not (viewer := viewer.strip()[:100]):
            return
        identity = f'twitch:{viewer_id}' if isinstance(viewer_id, str) and viewer_id.isdecimal() else viewer.casefold()
        db.execute('INSERT INTO support_receipt_viewers VALUES(?,?,?,?)', (uid, event_key, identity, viewer))

    @staticmethod
    def record_support_quantity(db, uid, event_key, quantity, currency=None):
        db.execute('INSERT INTO support_receipt_details VALUES(?,?,?,?)',
                   (uid, event_key, str(quantity), currency))

    @staticmethod
    def read_rules(db, uid):
        db.execute('INSERT OR IGNORE INTO rules(user_id) VALUES(?)', (uid,))
        row = dict(db.execute('SELECT * FROM rules WHERE user_id=?', (uid,)).fetchone())
        row.pop('user_id')
        for key in RULE_SWITCHES:
            row[key] = bool(row[key])
        row['bonuses'] = json.loads(row['bonuses'])
        return row

    def rules(self, uid):
        with self.connection() as db:
            return self.read_rules(db, uid)

    def save_rules(self, uid, values):
        with self.connection() as db:
            return self.write_rules(db, uid, values)

    @staticmethod
    def write_rules(db, uid, values):
        saved = Store.read_rules(db, uid)
        values = validated_rules(values, saved)
        if db.execute('SELECT 1 FROM interaction_bindings WHERE user_id=? AND reward_id IN (?,?)',
                      (uid, values['reward_id'], values['fries_reward_id'])).fetchone():
            raise ValueError('This Twitch reward is already linked to another challenge.')
        for kind, binding in [('sub', None), ('reward', 'reward_id'), ('fries', 'fries_reward_id')]:
            unit = kind + '_unit'
            if values[unit] != saved[unit] or (binding and values[binding] != saved[binding]):
                db.execute('DELETE FROM reward_batches WHERE user_id=? AND kind=?', (uid, kind))
        db.execute('UPDATE rules SET reward_id=:reward_id,reward_reps=:reward_reps,sub_reps=:sub_reps,'
                       'gift_reps=:gift_reps,bits_unit=:bits_unit,bits_reps=:bits_reps,bits_bundle_unit=:bits_bundle_unit,'
                       'bits_bundle_reps=:bits_bundle_reps,trigger_mode=:trigger_mode,fries_reward_id=:fries_reward_id,'
                       'fries_reps=:fries_reps,reward_daily_limit=:reward_daily_limit,'
                       'sub_enabled=:sub_enabled,gift_enabled=:gift_enabled,bits_enabled=:bits_enabled,'
                       'bits_bundle_enabled=:bits_bundle_enabled,reward_enabled=:reward_enabled,'
                       'sub_unit=:sub_unit,gift_unit=:gift_unit,reward_unit=:reward_unit,fries_unit=:fries_unit,'
                       'bonuses=:bonuses,fries_enabled=:fries_enabled WHERE user_id=:uid',
                       {**values, 'bonuses':json.dumps(values['bonuses']), 'uid': uid})
        return values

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
            if notification.event.kind == 'reward':
                kind = self.interactions.bound_kind(db, uid, notification.event.reward_id)
                if kind:
                    added = self.insert_event_receipt(db, uid, notification.key, notification.receipt_kind, 0, time.time())
                    if added:
                        self.interactions.enqueue(db, uid, kind, notification.queue_viewer)
                        record_twitch(db, uid, notification, reason='Queued as a separate challenge')
                    return added
            rules = self.read_rules(db, uid)
            change = event_change(notification.event, rules, user['owed'])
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
            record_twitch(db, uid, notification, rules, change, reason)
            if batch:
                db.execute('INSERT INTO reward_batches VALUES(?,?,?) ON CONFLICT(user_id,kind) '
                           'DO UPDATE SET progress=excluded.progress', (uid, batch, count))
            if matchable:
                db.execute('INSERT INTO subscription_notices VALUES(?,?,?,?,?,?,?)',
                           (uid, notification.key, notification.receipt_kind, subscriber, tier, notice_at, int(pair is not None)))
                if pair:
                    db.execute('UPDATE subscription_notices SET paired=1 WHERE user_id=? AND event_key=?',
                               (uid, pair['event_key']))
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
