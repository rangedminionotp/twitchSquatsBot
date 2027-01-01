"""Persist per-channel overlay designs and reactions without changing counts."""
import json
import time
from dataclasses import dataclass

from squat_capture.cloud.overlay.studio.studio_publication import install_publications, publication, stamp
from squat_capture.cloud.live.challenges.rep_rules import ChallengeConflict
from squat_capture.cloud.overlay.studio.overlay_design import (
    DEFAULT_THEME, free_theme, requires_pro, validate_theme,
)


def install(db):
    install_publications(db)
    db.executescript("""
        CREATE TABLE IF NOT EXISTS studio (
            user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            theme TEXT, chat INTEGER NOT NULL DEFAULT 0,
            setup INTEGER DEFAULT 0, chat_status TEXT DEFAULT 'off');
        CREATE TABLE IF NOT EXISTS memberships (
            user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            granted INTEGER NOT NULL DEFAULT 0, customer TEXT UNIQUE,
            paid_until REAL NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS site_pro_access (
            singleton INTEGER PRIMARY KEY CHECK(singleton=1),
            open_beta INTEGER NOT NULL CHECK(open_beta IN (0,1)));
    """)


@dataclass(frozen=True)
class ProAccess:
    owner: str = ''
    beta_default: bool = False

    def is_owner(self, uid):
        return bool(self.owner) and uid == self.owner

    def beta_enabled(self, db):
        row = db.execute('SELECT open_beta FROM site_pro_access WHERE singleton=1').fetchone()
        return bool(row[0]) if row else self.beta_default

    def plan(self, db, uid):
        beta = self.beta_enabled(db)
        pro = beta or self.is_owner(uid)
        if not pro:
            row = db.execute('SELECT granted,paid_until FROM memberships WHERE user_id=?',(uid,)).fetchone()
            pro = bool(row and (row[0] or row[1]>time.time()))
        return {'pro': pro, 'open_beta': beta}


def read_theme(db, uid, *, pro):
    row = db.execute('SELECT theme FROM studio WHERE user_id=?',(uid,)).fetchone()
    try:
        theme = json.loads(row[0]) if row and row[0] else DEFAULT_THEME.copy()
        validate_theme(theme)
    except (ValueError, TypeError, RecursionError):
        prior = db.execute('SELECT previous FROM studio_publications WHERE user_id=?', (uid,)).fetchone()
        try:
            theme = json.loads(json.loads(prior[0])[0]) if prior else DEFAULT_THEME.copy()
            validate_theme(theme)
        except (ValueError, TypeError, IndexError, KeyError, RecursionError):
            theme = DEFAULT_THEME.copy()
    if requires_pro(theme) and not pro:
        return free_theme(theme)
    return theme


class OverlayStudio:
    def __init__(self, connection, overlays, *, access=ProAccess()):
        self.connection = connection
        self.overlays = overlays
        self.access = access

    def beta_enabled(self):
        with self.connection() as db:
            return self.access.beta_enabled(db)

    def set_beta(self, uid, enabled):
        if not self.access.is_owner(uid):
            raise PermissionError()
        if type(enabled) is not bool:
            raise ValueError()
        with self.connection() as db:
            db.execute('INSERT INTO site_pro_access(singleton,open_beta) VALUES(1,?) '
                       'ON CONFLICT(singleton) DO UPDATE SET open_beta=excluded.open_beta', (enabled,))
        return {'open_beta':enabled}

    def public(self, uid):
        with self.connection() as db:
            db.execute('BEGIN')
            saved = db.execute('SELECT theme IS NOT NULL FROM studio WHERE user_id=?', (uid,)).fetchone()
            plan = self.access.plan(db, uid)
            return {'theme': read_theme(db, uid, pro=plan['pro']), 'theme_saved': bool(saved and saved[0]),
                    'revision': stamp(db, uid, self.overlays), 'bindings': publication(db, uid)[1], **plan}

    def save(self, uid, theme):
        if not isinstance(theme,dict):
            raise ValueError()
        theme = theme.copy()
        update_animation = 'animation' in theme
        animation = theme.pop('animation', None)
        validate_theme(theme)
        with self.connection(notify_uid=uid) as db:
            db.execute('BEGIN IMMEDIATE')
            if 'template' in theme or publication(db, uid)[0]:
                raise ChallengeConflict('Reload Overlay Studio to edit this version.')
            if requires_pro(theme) and not self.access.plan(db, uid)['pro']:
                raise ChallengeConflict('This design requires Pro.')
            if update_animation:
                self.overlays.write_overlay_animation(db, uid, animation)
            db.execute('INSERT INTO studio(user_id,theme) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET theme=excluded.theme',
                       (uid,json.dumps(theme)))
        return {'theme':theme}
