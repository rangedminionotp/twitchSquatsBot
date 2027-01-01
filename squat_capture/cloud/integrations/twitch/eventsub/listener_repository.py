"""Twitch listener preferences and EventSub subscription lifecycle."""
import time


class ListenerRepository:
    def __init__(self, connection):
        self.connection = connection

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
                db.execute('DELETE FROM subscription_checks WHERE user_id=?', (uid,))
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
