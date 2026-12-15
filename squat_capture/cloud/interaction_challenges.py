"""Channel Points bindings and the broadcaster's interaction queue."""
import time
from uuid import UUID

from squat_capture.cloud.challenge_types import CUSTOM_GOALS, INTERACTION_TEMPLATES, custom_template, timer_deadline
from squat_capture.cloud.rep_rules import ChallengeConflict
from squat_capture.cloud.studio import is_pro


class InteractionChallenges:
    def __init__(self, connection, clock=time.time):
        self.connection = connection
        self.clock = clock
        with connection() as db:
            db.executescript('''
                CREATE TABLE IF NOT EXISTS interaction_bindings (
                    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    kind TEXT NOT NULL, reward_id TEXT NOT NULL,
                    PRIMARY KEY (user_id, kind), UNIQUE (user_id, reward_id));
                CREATE TABLE IF NOT EXISTS interaction_queue (
                    id INTEGER PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    kind TEXT NOT NULL, viewer TEXT NOT NULL, completed_at REAL);
                CREATE INDEX IF NOT EXISTS interaction_queue_owner ON interaction_queue(user_id, completed_at, id);
                CREATE TABLE IF NOT EXISTS custom_challenges (
                    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    id TEXT NOT NULL, title TEXT NOT NULL, completion TEXT NOT NULL, target INTEGER NOT NULL,
                    PRIMARY KEY (user_id, id));
            ''')
            columns = {row['name'] for row in db.execute('PRAGMA table_info(interaction_queue)')}
            if 'ends_at' not in columns:
                db.execute('ALTER TABLE interaction_queue ADD COLUMN ends_at REAL')
            if 'progress' not in columns:
                db.execute('ALTER TABLE interaction_queue ADD COLUMN progress INTEGER NOT NULL DEFAULT 0')

    def create(self, uid, request_id, title, completion, target):
        try:
            kind = f'custom:{UUID(request_id)}'
        except (TypeError, ValueError, AttributeError):
            raise ValueError('Invalid challenge request.') from None
        template = custom_template(kind, title, completion, target)
        with self.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            if not self.template(db, uid, kind) and not is_pro(db, uid):
                count = db.execute('SELECT COUNT(*) FROM custom_challenges WHERE user_id=?',(uid,)).fetchone()[0]
                if count >= 3:
                    raise ChallengeConflict('Free includes three custom challenges. Remove an unused one or upgrade to Pro.')
            db.execute('INSERT INTO custom_challenges VALUES(?,?,?,?,?) ON CONFLICT(user_id,id) DO NOTHING',
                       (uid, kind, template.title, template.completion, template.goal.default))
            saved = self.template(db, uid, kind)
            if saved != template:
                raise ChallengeConflict('This challenge request has already been used.')
        return {'id':kind}

    def remove(self, uid, kind):
        if not isinstance(kind, str) or not kind.startswith('custom:'):
            raise ValueError()
        with self.connection(notify_uid=uid) as db:
            db.execute('BEGIN IMMEDIATE')
            if db.execute("""SELECT 1 FROM interaction_queue WHERE user_id=? AND kind=?
                    AND completed_at IS NULL AND (ends_at IS NULL OR ends_at>?)""",(uid,kind,self.clock())).fetchone():
                raise ChallengeConflict('Finish queued challenges first.')
            db.execute('DELETE FROM interaction_bindings WHERE user_id=? AND kind=?',(uid,kind))
            db.execute('DELETE FROM custom_challenges WHERE user_id=? AND id=?',(uid,kind))
        return {'removed':True}

    @staticmethod
    def template(db, uid, kind):
        if kind in INTERACTION_TEMPLATES:
            return INTERACTION_TEMPLATES[kind]
        row = db.execute('SELECT title,completion,target FROM custom_challenges WHERE user_id=? AND id=?',
                         (uid, kind)).fetchone()
        return custom_template(kind, **dict(row)) if row else None

    def bind(self, uid, kind, reward_id):
        if not isinstance(kind, str):
            raise ValueError('Unknown challenge type.')
        if not isinstance(reward_id, str) or len(reward_id) > 100 or reward_id != reward_id.strip():
            raise ValueError('Invalid Twitch reward ID.')
        with self.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            if not self.template(db, uid, kind):
                raise ValueError('Unknown challenge type.')
            if not reward_id:
                db.execute('DELETE FROM interaction_bindings WHERE user_id=? AND kind=?', (uid, kind))
                return {'reward_id': ''}
            if db.execute('SELECT 1 FROM rules WHERE user_id=? AND ? IN (reward_id, fries_reward_id)',
                          (uid, reward_id)).fetchone():
                raise ChallengeConflict('Choose a Twitch reward that is separate from squats and fries.')
            if db.execute('SELECT 1 FROM interaction_bindings WHERE user_id=? AND reward_id=? AND kind!=?',
                          (uid, reward_id, kind)).fetchone():
                raise ChallengeConflict('This Twitch reward is already linked to a challenge.')
            db.execute('INSERT INTO interaction_bindings VALUES(?,?,?) ON CONFLICT(user_id,kind) '
                       'DO UPDATE SET reward_id=excluded.reward_id', (uid, kind, reward_id))
        return {'reward_id': reward_id}

    def has_bindings(self, uid):
        with self.connection() as db:
            return db.execute('SELECT 1 FROM interaction_bindings WHERE user_id=?', (uid,)).fetchone() is not None

    @staticmethod
    def bound_kind(db, uid, reward_id):
        row = db.execute('SELECT kind FROM interaction_bindings WHERE user_id=? AND reward_id=?',
                         (uid, reward_id)).fetchone()
        return row['kind'] if row and InteractionChallenges.template(db, uid, row['kind']) else None

    @staticmethod
    def enqueue(db, uid, kind, viewer):
        db.execute('INSERT INTO interaction_queue(user_id,kind,viewer) VALUES(?,?,?)', (uid, kind, viewer))

    @staticmethod
    def validate_item(item_id):
        if type(item_id) is not int or not 1 <= item_id < 2**63:
            raise ValueError('Invalid challenge entry.')

    def start(self, uid, item_id, seconds):
        self.validate_item(item_id)
        with self.connection(notify_uid=uid) as db:
            db.execute('BEGIN IMMEDIATE')
            now = self.clock()
            row = db.execute('SELECT kind,ends_at,completed_at FROM interaction_queue WHERE id=? AND user_id=?',
                             (item_id, uid)).fetchone()
            if not row or row['completed_at'] is not None:
                raise ChallengeConflict('Challenge entry not found or already completed.')
            template = self.template(db, uid, row['kind'])
            if not template:
                raise ChallengeConflict('Challenge template not found.')
            deadline = timer_deadline(template, seconds, now)
            if row['ends_at'] is not None:
                return {'ends_at': row['ends_at']}
            if db.execute('SELECT 1 FROM interaction_queue WHERE user_id=? AND completed_at IS NULL AND ends_at>?',
                          (uid, now)).fetchone():
                raise ChallengeConflict('Wait for the current timer to finish.')
            db.execute('UPDATE interaction_queue SET ends_at=? WHERE id=?', (deadline, item_id))
        return {'ends_at': deadline}

    def complete(self, uid, item_id):
        self.validate_item(item_id)
        with self.connection(notify_uid=uid) as db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute('SELECT kind FROM interaction_queue WHERE id=? AND user_id=?', (item_id, uid)).fetchone()
            if not row:
                raise ChallengeConflict('Challenge entry not found.')
            kind = self.template(db, uid, row['kind'])
            if not kind or kind.completion != 'manual' or kind.goal.default != 1:
                raise ChallengeConflict('This challenge does not use manual completion.')
            db.execute('UPDATE interaction_queue SET completed_at=? WHERE id=? AND completed_at IS NULL',
                       (self.clock(), item_id))
        return {'completed': True}

    def progress(self, uid, item_id, count):
        self.validate_item(item_id)
        with self.connection(notify_uid=uid) as db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute('SELECT kind,progress FROM interaction_queue WHERE id=? AND user_id=?',
                             (item_id, uid)).fetchone()
            template = self.template(db, uid, row['kind']) if row else None
            if not template or template.completion == 'timed' or (template.completion == 'manual' and template.goal.default == 1):
                raise ChallengeConflict('Challenge does not accept manual progress.')
            target = template.goal.default
            if type(count) is not int or not 1 <= count <= target:
                raise ValueError('Invalid challenge progress.')
            if count > row['progress'] + 1:
                raise ChallengeConflict('Log one completion at a time.')
            if count > row['progress']:
                db.execute('UPDATE interaction_queue SET progress=?, completed_at=? WHERE id=?',
                           (count, self.clock() if count == target else None, item_id))
        return {'progress': max(count, row['progress'])}

    @staticmethod
    def entry(row, kind):
        return {**dict(row), **kind.public(),
                'default_seconds': kind.goal.default if kind.completion == 'timed' else None}

    def snapshot(self, uid):
        with self.connection() as db:
            now = self.clock()
            bindings = {row['kind']: row['reward_id'] for row in db.execute(
                'SELECT kind,reward_id FROM interaction_bindings WHERE user_id=?', (uid,))}
            templates = {**INTERACTION_TEMPLATES, **{
                row['id']: custom_template(row['id'], row['title'], row['completion'], row['target'])
                for row in db.execute('SELECT id,title,completion,target FROM custom_challenges WHERE user_id=? ORDER BY rowid', (uid,))
            }}
            pending = db.execute('SELECT id,kind,viewer,ends_at,progress FROM interaction_queue WHERE user_id=? '
                                 'AND completed_at IS NULL AND (ends_at IS NULL OR ends_at>?) '
                                 'ORDER BY ends_at IS NULL, id LIMIT 20', (uid, now))
            return {
                'types': [{'id': kind.key, **kind.public(), 'reward_id': bindings.get(kind.key, '')}
                          for kind in templates.values()],
                'create_modes': {mode: goal.public() for mode, goal in CUSTOM_GOALS.items()},
                'queue': [self.entry(row, templates[row['kind']]) for row in pending if row['kind'] in templates],
            }

    def overlay(self, db, uid):
        now = self.clock()
        row = db.execute('SELECT id,kind,viewer,ends_at,progress FROM interaction_queue WHERE user_id=? '
                         'AND completed_at IS NULL AND ends_at>? ORDER BY id LIMIT 1', (uid, now)).fetchone()
        if row and (kind := self.template(db, uid, row['kind'])):
            return {**self.entry(row, kind), 'completed': False}
        row = db.execute('SELECT id,kind,viewer,ends_at,progress FROM interaction_queue WHERE user_id=? '
                         'AND COALESCE(completed_at,ends_at) BETWEEN ? AND ? '
                         'ORDER BY COALESCE(completed_at,ends_at) DESC,id DESC LIMIT 1',
                         (uid, now - 6, now)).fetchone()
        if row and (kind := self.template(db, uid, row['kind'])):
            return {**self.entry(row, kind), 'completed': True}
        row = db.execute('SELECT id,kind,viewer,ends_at,progress FROM interaction_queue WHERE user_id=? '
                         'AND completed_at IS NULL AND ends_at IS NULL ORDER BY progress > 0 DESC,id LIMIT 1', (uid,)).fetchone()
        if row and (kind := self.template(db, uid, row['kind'])):
            return {**self.entry(row, kind), 'completed': False}
