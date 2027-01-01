"""Cloud database bootstrap and idempotent upgrades."""
from squat_capture.cloud.overlay.studio import overlay_studio
from squat_capture.cloud.reports.activity import activity_audit
from squat_capture.cloud.rewards.settlement import seasonal
from squat_capture.cloud.live.challenges.challenges import install_capture
from squat_capture.cloud.rewards.rules.debt_rules import RULE_SWITCHES, UNIT_FIELDS


def install(db):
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
    if 'activity_enabled' not in {row['name'] for row in db.execute('PRAGMA table_info(leaderboard_links)')}:
        db.execute('ALTER TABLE leaderboard_links ADD COLUMN activity_enabled INTEGER NOT NULL DEFAULT 0')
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

    # Older accounts used to create default settings lazily on their first read.
    db.execute('INSERT OR IGNORE INTO rules(user_id) SELECT id FROM users WHERE has_credentials=1')
    db.execute("""CREATE TABLE IF NOT EXISTS channel_guide (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        confirmed_overlay TEXT, deferred INTEGER NOT NULL DEFAULT 0, setup INTEGER NOT NULL DEFAULT 0)""")
    overlay_studio.install(db)
    install_capture(db)
    activity_audit.install(db)
    seasonal.install(db)
    install_subscription_reports(db)


def install_subscription_reports(db):
    # Display metadata and report-only credits never participate in counter settlement.
    db.execute("""CREATE TABLE IF NOT EXISTS subscription_checks (
        user_id TEXT PRIMARY KEY REFERENCES listeners(user_id) ON DELETE CASCADE,
        attempted REAL NOT NULL, checked REAL, started REAL, failed INTEGER NOT NULL DEFAULT 0,
        members TEXT NOT NULL DEFAULT '{}', pending TEXT NOT NULL DEFAULT '[]',
        findings TEXT NOT NULL DEFAULT '[]')""")
    columns = {row['name'] for row in db.execute('PRAGMA table_info(subscription_checks)')}
    for column, default in [('error_code', "''"), ('logins', "'{}'"), ('badge_status', "'off'")]:
        if column not in columns:
            db.execute(f"ALTER TABLE subscription_checks ADD COLUMN {column} TEXT NOT NULL DEFAULT {default}")
    db.execute("""CREATE TABLE IF NOT EXISTS subscription_tenure (
        user_id TEXT NOT NULL, event_key TEXT NOT NULL, months INTEGER NOT NULL CHECK(months BETWEEN 1 AND 12000),
        PRIMARY KEY(user_id,event_key),
        FOREIGN KEY(user_id,event_key) REFERENCES event_receipts(user_id,event_key) ON DELETE CASCADE)""")
    db.execute("""CREATE TABLE IF NOT EXISTS subscription_credits (
        id INTEGER PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        event_key TEXT NOT NULL, created INTEGER NOT NULL, twitch_id TEXT NOT NULL, viewer TEXT NOT NULL,
        label TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>0),
        months INTEGER NOT NULL CHECK(months BETWEEN 1 AND 12000),
        UNIQUE(user_id,event_key), UNIQUE(user_id,twitch_id,created))""")
    db.execute("CREATE INDEX IF NOT EXISTS latest_subscription_credit ON subscription_credits(user_id,id)")
    db.execute("""CREATE TABLE IF NOT EXISTS renewal_observations (
        user_id TEXT NOT NULL REFERENCES subscription_checks(user_id) ON DELETE CASCADE,
        viewer_id TEXT NOT NULL, viewer TEXT NOT NULL, months INTEGER NOT NULL,
        prior INTEGER, observed REAL NOT NULL, source TEXT NOT NULL,
        decision TEXT NOT NULL, PRIMARY KEY(user_id,viewer_id,months))""")
    # Prefer a late real receipt over its manually confirmed display-only counterpart.
    db.execute("""CREATE VIEW IF NOT EXISTS visible_subscription_credits AS
        SELECT c.* FROM subscription_credits c WHERE c.event_key NOT LIKE 'renewal:%'
        OR NOT EXISTS (
            SELECT 1 FROM subscription_notices s JOIN event_receipts r USING(user_id,event_key)
            LEFT JOIN subscription_tenure t USING(user_id,event_key)
            WHERE s.user_id=c.user_id AND s.viewer_id=c.twitch_id
            AND (t.months=c.months OR (t.months IS NULL AND ABS(r.created-c.created)<=86400))
        )""")
