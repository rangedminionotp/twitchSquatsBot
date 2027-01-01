"""Tenant-scoped challenge execution and cumulative camera acknowledgments.

Camera frames stay in the browser. A lease is coordination, not proof of exercise.
"""
import secrets
import time
from squat_capture.cloud.reports.activity import activity_audit
from squat_capture.cloud.live.challenges.daily_reps import DailyReps, install as install_rep_log
from squat_capture.cloud.live.challenges.rep_rules import (
    ChallengeConflict, DailyLimitReached, completion_totals, daily_set_target, pending_reps,
    plan_progress, validate_free_target, validate_reported_count, validate_set_capacity,
)


def install_capture(db):
    db.executescript('''
        CREATE TABLE IF NOT EXISTS capture_runs (
            id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
            challenge_seq INTEGER NOT NULL UNIQUE REFERENCES challenges(seq),
            status TEXT NOT NULL, accepted INTEGER NOT NULL DEFAULT 0,
            page_id TEXT NOT NULL DEFAULT '', lease TEXT NOT NULL DEFAULT '',
            lease_until REAL NOT NULL DEFAULT 0);
        CREATE UNIQUE INDEX IF NOT EXISTS one_live_capture ON capture_runs(user_id)
            WHERE status IN ('active','paused');
        CREATE INDEX IF NOT EXISTS completed_capture ON capture_runs(user_id)
            WHERE status='completed';
        CREATE TABLE IF NOT EXISTS capture_commands (
            user_id TEXT NOT NULL REFERENCES users(id), request_id TEXT NOT NULL,
            run_id TEXT NOT NULL REFERENCES capture_runs(id),
            PRIMARY KEY(user_id,request_id));
    ''')
    columns = {row['name'] for row in db.execute('PRAGMA table_info(capture_runs)')}
    if 'auto_target' not in columns:
        db.execute('ALTER TABLE capture_runs ADD COLUMN auto_target INTEGER')
    if 'next_run' not in columns:
        db.execute('ALTER TABLE capture_runs ADD COLUMN next_run TEXT')
    install_rep_log(db)


class Challenges:
    def __init__(self, store, clock=time.time):
        self.store, self.clock = store, clock
        self.daily = DailyReps(store, clock)

    @staticmethod
    def identifier(value):
        if not isinstance(value,str) or not 1 <= len(value) <= 100:
            raise ValueError('Invalid identifier')
        return value

    def snapshot(self, db, uid, run_id=None):
        query = ("SELECT r.id,r.status,r.accepted,r.lease_until,r.auto_target,c.seq,c.viewer,c.target,c.done,CASE WHEN c.event_key LIKE 'free:%' THEN 'free' ELSE 'queue' END AS mode "
                 'FROM capture_runs r JOIN challenges c ON c.seq=r.challenge_seq WHERE r.user_id=? ')
        row = db.execute(query + ('AND r.id=?' if run_id else "AND r.status IN ('active','paused')"),
                         (uid,run_id) if run_id else (uid,)).fetchone()
        if not row:
            return None
        result = dict(row)
        if result['auto_target'] is None:
            result.pop('auto_target')
        result['camera_connected'] = result.pop('lease_until') > self.clock()
        return result

    def state(self, uid, run_id=None):
        with self.store.connection() as db:
            return self.snapshot(db,uid,run_id)

    @staticmethod
    def insert_free(db, uid, target):
        return db.execute('INSERT INTO challenges(user_id,event_key,viewer,target) VALUES(?,?,?,?)',
                          (uid,'free:'+secrets.token_urlsafe(32),'Free capture',target)).lastrowid

    def _create_run(self, db, uid, free_target, auto_continue):
        challenge = db.execute("SELECT seq FROM challenges WHERE user_id=? AND done<target AND event_key NOT LIKE 'free:%' ORDER BY seq LIMIT 1",
                               (uid,)).fetchone()
        if free_target is not None:
            target = daily_set_target(free_target, self.daily.snapshot(db, uid, self.clock())['remaining']) if auto_continue else free_target
            challenge = {'seq':self.insert_free(db, uid, target)}
        if not challenge:
            raise ChallengeConflict('No queued challenge. Wait for a matching redemption.')
        run_id = secrets.token_urlsafe(32)
        db.execute("INSERT INTO capture_runs(id,user_id,challenge_seq,status,auto_target) VALUES(?,?,?,'active',?)",
                   (run_id,uid,challenge['seq'],free_target if auto_continue else None))
        return run_id

    def start(self, uid, request_id, free_target=None, auto_continue=False):
        self.identifier(request_id)
        if type(auto_continue) is not bool or (auto_continue and free_target is None):
            raise ValueError('Invalid automatic set mode.')
        if free_target is not None:
            validate_free_target(free_target)
        with self.store.connection(notify_uid=uid) as db:
            db.execute('BEGIN IMMEDIATE')
            prior = db.execute('SELECT run_id FROM capture_commands WHERE user_id=? AND request_id=?',
                               (uid,request_id)).fetchone()
            if prior:
                return self.snapshot(db,uid,prior['run_id'])
            run = self.snapshot(db,uid)
            if run:
                if auto_continue:
                    raise ChallengeConflict('Finish or end the current set before starting automatic sets.')
                if (free_target is not None) != (run['mode']=='free'):
                    raise ChallengeConflict('Finish the current challenge or end the free set before switching modes.')
                run_id = run['id']
                db.execute("UPDATE capture_runs SET status='active' WHERE id=?",(run_id,))
            else:
                run_id = self._create_run(db, uid, free_target, auto_continue)
            db.execute('INSERT INTO capture_commands VALUES(?,?,?)',(uid,request_id,run_id))
            return self.snapshot(db,uid,run_id)

    def set_auto_continue(self, uid, run_id, enabled):
        self.identifier(run_id)
        if type(enabled) is not bool:
            raise ValueError('Invalid automatic set mode.')
        with self.store.connection(notify_uid=uid) as db:
            db.execute('BEGIN IMMEDIATE')
            run = self.snapshot(db, uid, run_id)
            if not run or run['mode'] != 'free' or run['status'] not in ('active', 'paused'):
                raise ChallengeConflict('Select the current free set to change auto-start.')
            target = None
            if enabled:
                target = run.get('auto_target', run['target'])
                daily_set_target(target, self.daily.snapshot(db, uid, self.clock())['remaining'])
            db.execute('UPDATE capture_runs SET auto_target=? WHERE id=? AND user_id=?',
                       (target, run_id, uid))
            return self.snapshot(db, uid, run_id)

    def set_target(self, uid, run_id, target):
        self.identifier(run_id)
        with self.store.connection(notify_uid=uid) as db:
            db.execute('BEGIN IMMEDIATE')
            run = self.snapshot(db, uid, run_id)
            if not run or run['status'] not in ('active', 'paused'):
                raise ChallengeConflict('Start a set to change its upper limit.')
            validate_free_target(target, run['done'])
            if 'auto_target' in run:
                budget = self.daily.snapshot(db, uid, self.clock())['remaining']
                maximum = daily_set_target(target, budget)
                target, auto_target = min(target, run['done'] + maximum), target
                db.execute('UPDATE capture_runs SET auto_target=? WHERE id=?', (auto_target, run_id))
            db.execute('UPDATE challenges SET target=? WHERE seq=?', (target, run['seq']))
            return self.snapshot(db, uid, run_id)

    def end_free(self, uid, run_id):
        self.identifier(run_id)
        with self.store.connection(notify_uid=uid) as db:
            db.execute('BEGIN IMMEDIATE')
            run = self.snapshot(db,uid,run_id)
            if not run or run['mode']!='free':
                raise ChallengeConflict('Only a free capture set can be ended early.')
            db.execute("UPDATE capture_runs SET status='stopped',lease='',lease_until=0 WHERE user_id=? AND id=? AND status IN ('active','paused')",(uid,run_id))
            return self.snapshot(db,uid,run_id)

    def pause(self, uid, run_id):
        self.identifier(run_id)
        with self.store.connection(notify_uid=uid) as db:
            db.execute('BEGIN IMMEDIATE')
            if not self.snapshot(db,uid,run_id):
                raise ChallengeConflict('Challenge not found for this account.')
            # Invalidate the lease: a resumed page must acquire a fresh token.
            db.execute("UPDATE capture_runs SET status='paused',lease='',lease_until=0 WHERE user_id=? AND id=? AND status='active'",
                       (uid,run_id))
            return self.snapshot(db,uid,run_id)

    def claim(self, uid, run_id, page_id):
        self.identifier(run_id); self.identifier(page_id)
        with self.store.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            return self._claim(db, uid, run_id, page_id)

    def begin_capture(self, uid, request_id, page_id, run_id, target, auto_continue, queue_seq):
        """Start the selected set or resume exactly the paused set shown by Camera."""
        self.identifier(request_id)
        self.identifier(page_id)
        if sum(value is not None for value in (run_id, target, queue_seq)) != 1:
            raise ValueError('Select one set to capture.')
        if type(auto_continue) is not bool or (auto_continue and target is None):
            raise ValueError('Invalid automatic set mode.')
        if run_id is not None:
            self.identifier(run_id)
        if target is not None:
            validate_free_target(target)
        if queue_seq is not None and (type(queue_seq) is not int or queue_seq < 1):
            raise ValueError('Invalid queued set.')

        # Serialize against Live control. A failed lease must also roll back the start.
        with self.store.connection(notify_uid=uid) as db:
            db.execute('BEGIN IMMEDIATE')
            prior = db.execute('SELECT run_id FROM capture_commands WHERE user_id=? AND request_id=?',
                               (uid, request_id)).fetchone()
            if prior:
                return self._claim(db, uid, prior['run_id'], page_id)
            current = self.snapshot(db, uid)
            if run_id is not None:
                if not current or current['id'] != run_id or current['status'] != 'paused':
                    raise ChallengeConflict('The paused set changed. Check the current set and try again.')
                db.execute("UPDATE capture_runs SET status='active' WHERE id=?", (run_id,))
            else:
                if current:
                    raise ChallengeConflict('A set already started. Check the current set and try again.')
                run_id = self._create_run(db, uid, target, auto_continue)
                if queue_seq is not None and self.snapshot(db, uid, run_id)['seq'] != queue_seq:
                    raise ChallengeConflict('The queued set changed. Check the current set and try again.')
            db.execute('INSERT INTO capture_commands VALUES(?,?,?)', (uid, request_id, run_id))
            return self._claim(db, uid, run_id, page_id)

    def _claim(self, db, uid, run_id, page_id):
        run = db.execute('SELECT * FROM capture_runs WHERE user_id=? AND id=?',(uid,run_id)).fetchone()
        if not run or run['status'] != 'active':
            raise ChallengeConflict('Start or resume this challenge first.')
        now = self.clock()
        if self.daily.snapshot(db, uid, now)['remaining'] == 0:
            raise DailyLimitReached('Daily rep limit reached. Try again after local midnight.')
        if run['lease_until'] > now and run['page_id'] != page_id:
            raise ChallengeConflict('Another camera page owns this challenge. Close it and wait 15 seconds.')
        lease = run['lease'] if run['page_id'] == page_id and run['lease_until'] > now else secrets.token_urlsafe(32)
        db.execute('UPDATE capture_runs SET page_id=?,lease=?,lease_until=? WHERE id=?',
                   (page_id,lease,now+15,run_id))
        return {'run':self.snapshot(db,uid,run_id),'lease':lease,'lease_seconds':15}

    def progress(self, uid, run_id, lease, count):
        self.identifier(run_id); self.identifier(lease)
        validate_reported_count(count)
        with self.store.connection(notify_uid=uid) as db:
            db.execute('BEGIN IMMEDIATE')
            return self.apply_progress(db, uid, run_id, lease, count)

    def apply_progress(self, db, uid, run_id, lease, count):
        run = db.execute('SELECT * FROM capture_runs WHERE user_id=? AND id=?',(uid,run_id)).fetchone()
        if not run:
            raise ChallengeConflict('Challenge not found for this account.')
        now = self.clock()
        requested = pending_reps(
            count, accepted=run['accepted'], status=run['status'], lease_until=run['lease_until'],
            current_lease=run['lease'], lease=lease, now=now,
        )
        if not requested:
            return self.progress_reply(db, uid, run, lease, now)
        challenge = db.execute('SELECT target,done FROM challenges WHERE seq=?',(run['challenge_seq'],)).fetchone()
        validate_set_capacity(requested, challenge['done'], challenge['target'])
        remaining = self.daily.snapshot(db, uid, now)['remaining']
        plan = plan_progress(requested, accepted=run['accepted'], done=challenge['done'],
                             target=challenge['target'], daily_remaining=remaining)
        if plan.release_lease:
            db.execute("UPDATE capture_runs SET lease='',lease_until=0 WHERE id=?", (run_id,))
        if plan.delta:
            self.record_progress(db, uid, run, plan, now)
        if plan.status == 'completed' and run['auto_target'] and remaining is not None and remaining > plan.delta:
            self.advance_free(db, uid, run, remaining - plan.delta)
        if run['auto_target'] and plan.daily_limit_reached and plan.status != 'completed':
            db.execute("UPDATE capture_runs SET status='stopped',lease='',lease_until=0 WHERE id=?", (run_id,))
        run = db.execute('SELECT * FROM capture_runs WHERE id=?', (run_id,)).fetchone()
        result = self.progress_reply(db, uid, run, lease, now)
        if plan.daily_limit_reached:
            result['daily_limit_reached'] = True
        return result

    def advance_free(self, db, uid, run, remaining):
        target = daily_set_target(run['auto_target'], remaining)
        next_run = secrets.token_urlsafe(32)
        seq = self.insert_free(db, uid, target)
        db.execute("""INSERT INTO capture_runs(id,user_id,challenge_seq,status,page_id,lease,lease_until,auto_target)
                      VALUES(?,?,?,'active',?,?,?,?)""",
                   (next_run, uid, seq, run['page_id'], run['lease'], run['lease_until'], run['auto_target']))
        db.execute('UPDATE capture_runs SET next_run=? WHERE id=?', (next_run, run['id']))

    def progress_reply(self, db, uid, run, lease, now):
        result = {'accepted':run['accepted'], 'run':self.snapshot(db, uid, run['id'])}
        if run['next_run'] and lease == run['lease']:
            next_run = db.execute("""SELECT id FROM capture_runs WHERE id=? AND status='active'
                                     AND lease=? AND lease_until>?""", (run['next_run'], lease, now)).fetchone()
            if next_run:
                result['next_run'] = self.snapshot(db, uid, next_run['id'])
        return result

    @staticmethod
    def record_progress(db, uid, run, plan, now):
        user = db.execute('SELECT owed,lifetime FROM users WHERE id=?', (uid,)).fetchone()
        owed, lifetime = completion_totals(user['owed'], user['lifetime'], plan.delta)
        activity_audit.workout(db, uid, now, user['owed'], owed, plan.delta)
        db.execute('UPDATE users SET owed=?,lifetime=? WHERE id=?', (owed, lifetime, uid))
        db.execute('UPDATE challenges SET done=done+? WHERE seq=?', (plan.delta, run['challenge_seq']))
        # The Twitch observation timestamp uses wall time, independent of the capture clock.
        db.execute("UPDATE stream_sessions SET completed=completed+? WHERE user_id=? AND stream_id=(SELECT stream_id FROM stream_state WHERE user_id=? AND state='live' AND checked>?)",
                   (plan.delta, uid, uid, time.time() - 120))
        db.execute('UPDATE capture_runs SET accepted=?,status=? WHERE id=?', (plan.accepted, plan.status, run['id']))
        db.execute('INSERT INTO broadcaster_rep_log(user_id,recorded,reps,challenge_seq) VALUES(?,?,?,?)',
                   (uid, now, plan.delta, run['challenge_seq']))
