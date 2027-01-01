"""Private channel state, separate from portable themes and read-only sources."""
import json
import secrets
import time

from squat_capture.cloud.overlay.studio.overlay_design import requires_pro, validate_theme
from squat_capture.cloud.live.challenges.rep_rules import ChallengeConflict
from squat_capture.cloud.overlay.studio.studio_schema import identifier, require, text
from squat_capture.cloud.auth.token_hash import digest


def install_publications(db):
    db.executescript("""
        CREATE TABLE IF NOT EXISTS studio_publications (
            user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            revision INTEGER NOT NULL, bindings TEXT NOT NULL, previous TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS studio_library (
            user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
            id TEXT, name TEXT NOT NULL, theme TEXT NOT NULL, PRIMARY KEY(user_id,id));
        CREATE TABLE IF NOT EXISTS studio_reaction_receipts (
            user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
            event_hash TEXT NOT NULL, PRIMARY KEY(user_id,event_hash)) WITHOUT ROWID;
        CREATE TABLE IF NOT EXISTS studio_redemptions (
            user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
            event_key TEXT, revision INTEGER, slot TEXT, created REAL,
            PRIMARY KEY(user_id,event_key));
        CREATE INDEX IF NOT EXISTS studio_recent ON studio_redemptions(user_id,created);
    """)


def publication(db, uid):
    state = db.execute('SELECT revision,bindings FROM studio_publications WHERE user_id=?', (uid,)).fetchone()
    return (state[0], json.loads(state[1])) if state else (0, {})


def live_bindings(theme, bindings):
    return {slot: bindings[slot] for rule in theme.get('template', {}).get('rules', [])
            if rule['enabled'] and (slot := rule['trigger']['slotId']) in bindings}


def reaction_received(db, uid, key):
    return db.execute('SELECT 1 FROM studio_reaction_receipts WHERE user_id=? AND event_hash=?',
                      (uid, digest(key))).fetchone() is not None


def record_redemption(db, uid, key, reward, *, presentation_only):
    """Route a new redemption inside the same transaction as any exercise receipt."""
    revision, bindings = publication(db, uid)
    slot = next((k for k, value in bindings.items() if value == reward), None)
    if not slot:
        return False
    if presentation_only:
        # The short-lived SSE window cannot deduplicate a later retry after a rule change.
        db.execute('INSERT INTO studio_reaction_receipts VALUES(?,?)', (uid, digest(key)))
    now = time.time()
    db.execute('DELETE FROM studio_redemptions WHERE user_id=? AND created<?', (uid, now - 6))
    db.execute('INSERT INTO studio_redemptions VALUES(?,?,?,?,?)', (uid, key, revision, slot, now))
    return True


def stamp(db, uid, overlays):
    row = db.execute('SELECT theme FROM studio WHERE user_id=?', (uid,)).fetchone()
    rev, _ = publication(db, uid)
    return digest(json.dumps([rev, row[0] if row else None, overlays.read_overlay_animation(db, uid)]))


def checked(theme):
    require(isinstance(theme, dict) and 'template' in theme)
    theme = theme.copy()
    animation = theme.pop('animation', 'both')
    require(animation in ('off', 'both', 'surprise', 'fries'))
    validate_theme(theme)
    require(len(json.dumps(theme, ensure_ascii=False).encode()) <= 49152)
    return theme, animation


class Publications:
    def __init__(self, studio, fetch_rewards):
        self.studio = studio
        self.fetch_rewards = fetch_rewards

    def register(self, actions):
        actions.command('/api/studio/apply', self.apply, fields=('theme', 'bindings', 'revision'), max_body=65536)
        actions.command('/api/studio/copy', self.copy, fields=('theme',), max_body=65536)
        actions.command('/api/studio/library', self.library)
        actions.command('/api/studio/remove-copy', self.remove, fields=('key',))

    def authorize(self, db, uid, theme):
        if requires_pro(theme) and not self.studio.access.plan(db, uid)['pro']:
            raise ChallengeConflict('This design requires Pro.')

    def library(self, uid):
        with self.studio.connection() as db:
            return {'copies': [{'key': row[0], 'theme': json.loads(row[1])} for row in db.execute(
                'SELECT id,theme FROM studio_library WHERE user_id=? ORDER BY rowid DESC', (uid,))]}

    def remove(self, uid, key):
        with self.studio.connection() as db:
            require(db.execute('DELETE FROM studio_library WHERE user_id=? AND id=?', (uid, identifier(key))).rowcount)
        return {'removed': True}

    def copy(self, uid, theme):
        theme, animation = checked(theme)
        key = secrets.token_hex(12)
        with self.studio.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            self.authorize(db, uid, theme)
            if db.execute('SELECT COUNT(*) FROM studio_library WHERE user_id=?', (uid,)).fetchone()[0] >= 12:
                raise ChallengeConflict('Remove a saved copy first. Your library holds 12 templates.')
            db.execute('INSERT INTO studio_library VALUES(?,?,?,?)',
                       (uid, key, theme['template']['name'], json.dumps(dict(theme, animation=animation))))
        return {'key': key}

    def apply(self, uid, theme, bindings, revision):
        theme, animation = checked(theme)
        slots = {slot['id'] for slot in theme['template']['slots'] if slot['kind'] == 'reward'}
        require(isinstance(bindings, dict) and bindings.keys() <= slots and text(revision, 64))
        require(all(text(v, 128) and v for v in bindings.values()) and len(set(bindings.values())) == len(bindings))
        # Never hold SQLite's write lock across the authenticated Twitch read.
        if bindings:
            try:
                owned = {item['id'] for item in self.fetch_rewards(uid) if item['enabled']}
            except (OSError, ValueError, KeyError, TypeError):
                raise ChallengeConflict('Check Twitch reward access or disconnect unavailable rewards.') from None
            if not set(bindings.values()) <= owned:
                raise ChallengeConflict('Reconnect unavailable rewards before applying.')
        studio = self.studio
        with studio.connection(notify_uid=uid) as db:
            db.execute('BEGIN IMMEDIATE')
            self.authorize(db, uid, theme)
            if revision != stamp(db, uid, studio.overlays):
                raise ChallengeConflict('Overlay changed elsewhere. Save a copy or reload before applying.')
            old = db.execute('SELECT theme FROM studio WHERE user_id=?', (uid,)).fetchone()
            if old and old[0]:
                try:
                    validate_theme(json.loads(old[0]))
                except (ValueError, TypeError, RecursionError, KeyError):
                    raise ChallengeConflict('This overlay needs recovery or a newer editor. Save a copy instead.') from None
            rev, previous = publication(db, uid)
            backup = json.dumps([old[0] if old else None, studio.overlays.read_overlay_animation(db, uid), previous])
            db.execute('INSERT OR REPLACE INTO studio_publications VALUES(?,?,?,?)',
                       (uid, rev + 1, json.dumps(bindings), backup))
            studio.overlays.write_overlay_animation(db, uid, animation)
            db.execute('INSERT INTO studio(user_id,theme) VALUES(?,?) ON CONFLICT(user_id) '
                       'DO UPDATE SET theme=excluded.theme', (uid, json.dumps(theme, separators=(',', ':'))))
            return {'revision': stamp(db, uid, studio.overlays)}
