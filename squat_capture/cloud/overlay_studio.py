"""Persist per-channel overlay designs and reactions without changing counts."""
import json
import time

from squat_capture.cloud.rep_rules import ChallengeConflict
from squat_capture.cloud.overlay_design import (
    DEFAULT_THEME, free_theme, requires_pro, validate_theme,
)


def install(db):
    db.executescript("""
        CREATE TABLE IF NOT EXISTS studio (
            user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            theme TEXT, chat INTEGER NOT NULL DEFAULT 0,
            setup INTEGER DEFAULT 0, chat_status TEXT DEFAULT 'off');
        CREATE TABLE IF NOT EXISTS memberships (
            user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            granted INTEGER NOT NULL DEFAULT 0, customer TEXT UNIQUE,
            paid_until REAL NOT NULL DEFAULT 0);
    """)


def has_pro_access(db, uid, *, open_beta):
    # Beta is temporary access. Never turn it into a membership grant.
    if open_beta:
        return True
    row = db.execute('SELECT granted,paid_until FROM memberships WHERE user_id=?',(uid,)).fetchone()
    return bool(row and (row[0] or row[1]>time.time()))


def read_theme(db, uid, *, pro):
    row = db.execute('SELECT theme FROM studio WHERE user_id=?',(uid,)).fetchone()
    theme = json.loads(row[0]) if row and row[0] else DEFAULT_THEME.copy()
    if requires_pro(theme) and not pro:
        return free_theme(theme)
    return theme


class OverlayStudio:
    def __init__(self, connection, overlays, *, open_beta=False):
        self.connection = connection
        self.overlays = overlays
        self.open_beta = open_beta

    def public(self, uid):
        with self.connection() as db:
            db.execute('BEGIN')
            saved = db.execute('SELECT theme IS NOT NULL FROM studio WHERE user_id=?', (uid,)).fetchone()
            pro = has_pro_access(db, uid, open_beta=self.open_beta)
            return {'theme': read_theme(db, uid, pro=pro), 'theme_saved': bool(saved and saved[0]),
                    'pro': pro}

    def save(self, uid, theme):
        if not isinstance(theme,dict):
            raise ValueError()
        theme = theme.copy()
        update_animation = 'animation' in theme
        animation = theme.pop('animation', None)
        validate_theme(theme)
        with self.connection(notify_uid=uid) as db:
            db.execute('BEGIN IMMEDIATE')
            if requires_pro(theme) and not has_pro_access(db, uid, open_beta=self.open_beta):
                raise ChallengeConflict('This design requires Pro.')
            if update_animation:
                self.overlays.write_overlay_animation(db, uid, animation)
            db.execute('INSERT INTO studio(user_id,theme) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET theme=excluded.theme',
                       (uid,json.dumps(theme)))
        return {'theme':theme}
