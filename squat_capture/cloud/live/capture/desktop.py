"""Scoped, revocable Windows counter. Never consume cookies or overlay URLs here."""
import json
import os
import re
import secrets
import time

from squat_capture.cloud.live.challenges.rep_rules import ChallengeConflict, validate_free_target
from squat_capture.cloud.auth.token_hash import digest


def windows_installer():
    url = os.environ.get('WINDOWS_INSTALLER_URL', '')
    if re.fullmatch(r'https://[a-zA-Z0-9.-]+/(?:[a-zA-Z0-9_-]+/)*Exerfries(?:\.appinstaller|CounterSetup\.exe)', url):
        return url


class Desktop:
    def __init__(self, store, challenges):
        self.store, self.sets = store, challenges
        with store.connection() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS desktop_camera (
                    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                    code TEXT UNIQUE, expires REAL, device TEXT UNIQUE, target INTEGER NOT NULL,
                    enabled INTEGER DEFAULT 0, seen REAL DEFAULT 0, stream TEXT, last_run TEXT,
                    ticket TEXT, deadline REAL DEFAULT 0, last_ticket TEXT);
            """)

    def register(self, actions):
        actions.command('/api/desktop/code', self.issue)
        actions.command('/api/desktop/revoke', self.revoke)
        actions.command('/api/desktop/config', self.configure, fields=('enabled', 'target'))

    def issue(self, uid):
        code = secrets.token_hex(8).upper()
        with self.store.connection() as db:
            db.execute("""INSERT INTO desktop_camera(user_id,code,expires,target) VALUES(?,?,?,10)
                ON CONFLICT(user_id) DO UPDATE SET code=excluded.code,expires=excluded.expires""",
                       (uid, digest(code), time.time()+300))
        return {'code':code}

    @staticmethod
    def release_camera(db, uid):
        db.execute("""UPDATE capture_runs SET lease='', lease_until=0
                   WHERE user_id=? AND status='active' AND page_id=(
                       SELECT device FROM desktop_camera WHERE user_id=?)""", (uid,uid))

    def revoke(self, uid):
        with self.store.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            self.release_camera(db,uid)
            db.execute('DELETE FROM desktop_camera WHERE user_id=?', (uid,))
        return {'paired':False}

    def configure(self, uid, enabled, target):
        validate_free_target(target)
        if type(enabled) is not bool:
            raise ValueError()
        with self.store.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            if enabled and not self.sets.daily.snapshot(db, uid, time.time())['limit']:
                raise ChallengeConflict('Set a daily limit first.')
            if not enabled:
                self.release_camera(db,uid)
            if not db.execute("""UPDATE desktop_camera SET enabled=?,target=?,ticket=NULL,last_ticket=NULL,stream=NULL,last_run=NULL
                    WHERE user_id=? AND device IS NOT NULL""", (enabled, target, uid)).rowcount:
                raise ChallengeConflict('Pair this PC first.')
        return {'enabled':enabled}

    def public(self, uid):
        with self.store.connection() as db:
            row = db.execute('SELECT device IS NOT NULL,enabled,target,seen,deadline,ticket IS NOT NULL FROM desktop_camera WHERE user_id=?',
                             (uid,)).fetchone()
        now = time.time()
        return {'installer':windows_installer(), 'paired':bool(row and row[0]), 'enabled':bool(row and row[1]),
                'target':row[2] if row else 10, 'online':bool(row and row[3] > now-15),
                'ready':bool(row and row[1] and row[4]>now and row[5])}

    def off(self, token):
        with self.store.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute("""UPDATE desktop_camera SET ticket=NULL,last_ticket=NULL,seen=0
                              WHERE device=? RETURNING user_id""",(digest(token),)).fetchone()
            if not row:
                raise PermissionError()
            self.release_camera(db,row[0])
        return {'status':'Camera off'}

    def pair(self, code):
        if not isinstance(code, str) or len(code) != 16:
            raise ValueError()
        token = secrets.token_urlsafe(32)
        with self.store.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            previous = db.execute('SELECT user_id FROM desktop_camera WHERE code=? AND expires>?',
                                  (digest(code.upper()), time.time())).fetchone()
            if previous:
                self.release_camera(db, previous[0])
            row = db.execute("""UPDATE desktop_camera SET device=?,code=NULL,enabled=0,seen=0,
                ticket=NULL,last_ticket=NULL,stream=NULL,last_run=NULL WHERE code=? AND expires>?
                RETURNING user_id""", (digest(token), digest(code.upper()), time.time())).fetchone()
            if not row:
                raise PermissionError()
            login = db.execute('SELECT login FROM users WHERE id=?',(row[0],)).fetchone()[0]
        return {'token':token, 'login':login}

    def readiness(self, db, device, now, checks=None):
        """Check both before opening the camera and inside each rep transaction."""
        uid = device['user_id']
        if not device['enabled'] and checks is None:
            return 'Sync off', None, None
        reconnect = db.execute("SELECT 1 FROM auth_health WHERE user_id=? AND state='reconnect_required'", (uid,)).fetchone()
        stream = db.execute("SELECT stream_id,state FROM stream_state WHERE user_id=? AND checked>?",
                            (uid, now-120)).fetchone()
        budget = None
        if checks is not None:
            budget = self.sets.daily.snapshot(db, uid, now)
            checks.update(sync_enabled=bool(device['enabled']),
                          twitch='reconnect' if reconnect else stream[1] if stream else 'unknown',
                          daily_limit='unset' if not budget['limit'] else 'ready' if budget['remaining'] else 'reached')
        if not device['enabled']:
            return 'Sync off', None, None
        if reconnect:
            return 'Reconnect Twitch', None, None
        if not stream or stream[1] != 'live':
            return 'Waiting for Twitch live', None, None
        budget = budget or self.sets.daily.snapshot(db, uid, now)
        if not budget['limit'] or not budget['remaining']:
            return 'Check daily limit', None, None
        run = self.sets.snapshot(db, uid)
        if run and (run['status'] != 'active' or run['mode'] != 'free'):
            return 'Set paused or queued', None, None
        if not run and stream[0] == device['stream'] and device['last_run']:
            return 'Set ended · Start in Live control', None, None
        return None, stream[0], run

    def status(self, token):
        with self.store.connection() as db:
            db.execute('BEGIN')
            device = db.execute('SELECT * FROM desktop_camera WHERE device=?', (digest(token),)).fetchone()
            if not device:
                raise PermissionError()
            now = time.time()
            checks = {}
            reason, _, run = self.readiness(db, device, now, checks)
            if run and db.execute('''SELECT 1 FROM capture_runs WHERE user_id=? AND id=?
                                    AND lease_until>? AND page_id<>?''',
                                  (device['user_id'], run['id'], now, device['device'])).fetchone():
                reason = 'Another camera is counting'
            return {'allowed': reason is None, 'status': reason or 'Ready to open camera', **checks}

    def sync(self, token, ticket=None):
        if not isinstance(token,str) or not token or (ticket is not None and
                                                     (not isinstance(ticket,str) or not ticket or len(ticket)>80)):
            raise ValueError()
        with self.store.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            now = time.time()
            device = db.execute('SELECT * FROM desktop_camera WHERE device=?',(digest(token),)).fetchone()
            if not device:
                raise PermissionError()
            uid = device['user_id']
            def wait(message):
                self.release_camera(db,uid)
                db.execute('UPDATE desktop_camera SET ticket=NULL,last_ticket=NULL,seen=? WHERE user_id=?',(now,uid))
                return {'status':message}
            reason, stream_id, run = self.readiness(db, device, now)
            if reason:
                return wait(reason)
            same = stream_id == device['stream'] and (run['id'] if run else None) == device['last_run']
            current = same and device['ticket'] and device['deadline'] > now
            if ticket:
                # Replaying the last acknowledgement is read-only. A late
                # request must never release or extend a newer camera lease.
                if current and ticket == device['last_ticket']:
                    return {'ticket':device['ticket'], 'status':'Live sync'}
                if not current or ticket != device['ticket']:
                    return {'status':'Set changed · Rep skipped'}
            db.execute('UPDATE desktop_camera SET seen=? WHERE user_id=?',(now,uid))
            if ticket:
                if not run:
                    run_id = self.sets._create_run(db,uid,device['target'],True)
                else:
                    run_id = run['id']
                claim = self.sets._claim(db,uid,run_id,device['device'])
                result = self.sets.apply_progress(db, uid, run_id, claim['lease'], claim['run']['accepted']+1)
                run = result.get('next_run') or result['run']
                if run['status'] != 'active' or result.get('daily_limit_reached'):
                    db.execute('UPDATE desktop_camera SET stream=?,last_run=? WHERE user_id=?',(stream_id,run_id,uid))
                    reply = wait('Set complete')
                else:
                    reply = None
            else:
                reply = None
                if run:
                    self.sets._claim(db,uid,run['id'],device['device'])
            if reply is None:
                nonce = device['ticket'] if current and not ticket else secrets.token_urlsafe(24)
                last = ticket or (device['last_ticket'] if current else None)
                db.execute('UPDATE desktop_camera SET stream=?,last_run=?,ticket=?,last_ticket=?,deadline=? WHERE user_id=?',
                           (stream_id,run['id'] if run else None,nonce,last,now+12,uid))
                reply = {'ticket':nonce,'status':'Live sync'}
        if ticket:
            self.store.overlay_updates.notify(uid)
            self.store.console_updates.notify(uid)
        return reply

    def receive(self, handler, limiter):
        try:
            size = int(handler.headers.get('Content-Length','0'))
            auth = handler.headers.get('Authorization','')
            if (not 0 < size < 1024 or handler.headers.get('Transfer-Encoding') or
                    handler.headers.get('Content-Type') != 'application/json' or
                    handler.headers.get('Cookie') or not auth.startswith('Bearer ') or len(auth)>96):
                raise ValueError()
            pair = handler.path == '/desktop/pair'
            if not limiter.allow('desktop-pair' if pair else 'desktop:'+digest(auth), 30 if pair else 150):
                return handler.reply(429,{'error':'Try later'})
            data = json.loads(handler.rfile.read(size))
            off = handler.path == '/desktop/off'
            status = handler.path == '/desktop/status'
            if not isinstance(data,dict) or data.keys() != (set() if pair or off or status else {'ticket'}):
                raise ValueError()
            if pair:
                result = self.pair(auth[7:])
            elif status:
                result = self.status(auth[7:])
            elif off:
                result = self.off(auth[7:])
            else:
                result = self.sync(auth[7:],data['ticket'])
            handler.reply(200,result)
        except PermissionError:
            handler.reply(401,{'error':'Pair again'})
        except ChallengeConflict:
            handler.reply(409,{'error':'Camera busy or set changed'})
        except (ValueError, TypeError):
            handler.reply(400,{'error':'Invalid camera request'})
