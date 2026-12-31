"""Per-channel donation settings and atomic receipt storage."""
import json
import time
from decimal import InvalidOperation

from squat_capture.cloud.debt_rules import settle_tip
from squat_capture.cloud.rep_rules import local_day_bounds
from squat_capture.cloud.activity_records import record_tip
from squat_capture.cloud.bonus_rules import PROVIDERS, validate_tip_unit
from squat_capture.squat_rates import DEFAULT_SQUATS_PER_USD, number


class Donations:
    def __init__(self, store):
        self.store=store
        with store.connection() as db:
            db.execute('CREATE TABLE IF NOT EXISTS donation_settings(user_id TEXT NOT NULL REFERENCES users(id),source TEXT NOT NULL,config BLOB NOT NULL,PRIMARY KEY(user_id,source))')

    def worker_revisions(self):
        """One snapshot of configured connections. The encrypted blob is the revision."""
        with self.store.connection() as db:
            rows = db.execute('SELECT d.user_id, d.source, d.config FROM donation_settings d '
                              'JOIN users u ON u.id=d.user_id WHERE u.has_credentials=1')
            return {(uid, source): blob for uid, source, blob in rows if source in PROVIDERS}

    def decode_config(self, revision):
        return json.loads(self.store.cipher.decrypt(revision))

    def read(self, uid, source):
        if source not in PROVIDERS:raise ValueError('Unknown donation provider')
        with self.store.connection() as db:
            return self._read(db, uid, source)

    def _read(self, db, uid, source):
        row=db.execute('SELECT config FROM donation_settings WHERE user_id=? AND source=?',(uid,source)).fetchone()
        if not row:
            return None, {'enabled': False, 'unit': '1', 'squats': DEFAULT_SQUATS_PER_USD,
                          'currency': 'USD', 'token': '', 'channel': ''}
        return row['config'], self.decode_config(row['config'])

    def _write(self, db, uid, source, config):
        encrypted = self.store.cipher.encrypt(json.dumps(config).encode())
        db.execute('INSERT INTO donation_settings VALUES(?,?,?) ON CONFLICT(user_id,source) '
                   'DO UPDATE SET config=excluded.config', (uid, source, encrypted))

    def connect_streamlabs(self, uid, token, revision, session_hash):
        """Install just the socket credential, keeping the broadcaster's rate."""
        with self.store.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            current, config = self._read(db, uid, 'streamlabs')
            if current != revision or not db.execute(
                    "SELECT 1 FROM sessions WHERE hash=? AND user_id=? AND role='admin' AND expires>?",
                    (session_hash, uid, time.time())).fetchone():
                return False
            config.update(enabled=False, token=token, channel='')
            self._write(db, uid, 'streamlabs', config)
            return True

    def disconnect(self, uid, source):
        if source not in PROVIDERS:
            raise ValueError('Unknown donation provider')
        with self.store.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            _, config = self._read(db, uid, source)
            config.update(enabled=False, token='', channel='')
            self._write(db, uid, source, config)
        return {'donations': self.public(uid)}

    def public(self, uid):
        with self.store.connection() as db:
            return self.public_in(db, uid)

    def public_in(self, db, uid):
        result={}
        for source in PROVIDERS:
            _,config=self._read(db,uid,source)
            result[source]={k:config[k] for k in ('enabled','unit','squats','currency','channel')}
            if source == 'streamlabs':
                for key in ('per_tip_limit', 'daily_limit'):
                    result[source][key] = config.get(key, 0)
            result[source]['token_configured']=bool(config['token'])
            result[source]['rate_enabled']=config.get('rate_enabled', True)
        return result

    def write_rates(self, db, uid, tips):
        """Apply only changes to the conversion, preserving the connected account."""
        if not isinstance(tips, dict) or tips.keys() - set(PROVIDERS):
            raise ValueError('Invalid tip providers')
        for source, rate in tips.items():
            if not isinstance(rate, dict) or rate.keys() != {'unit', 'squats', 'rate_enabled', 'currency'}:
                raise ValueError('Invalid tip fields')
            validate_tip_unit(rate['unit'])
            if type(rate['rate_enabled']) is not bool or type(rate['squats']) is not int or not 1 <= rate['squats'] <= 100000:
                raise ValueError('Invalid tip rate')
            _, config = self._read(db, uid, source)
            if config['currency'] != rate['currency']:
                raise ValueError('Tip currency changed. Reload the page.')
            if any(config.get(key, True) != val for key, val in rate.items()):
                config.update(rate)
                self._write(db, uid, source, config)

    def save(self, uid, source, values):
        with self.store.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            self.write_settings(db, uid, source, values)
            return self.public_in(db, uid)

    def write_settings(self, db, uid, source, values):
        if source not in PROVIDERS:raise ValueError('Unknown donation provider')
        required={'enabled','unit','squats','currency','token','channel','clear_token'}
        limits = ('per_tip_limit', 'daily_limit') if source == 'streamlabs' else ()
        if set(values)-set(limits)!=required or type(values['enabled']) is not bool or type(values['clear_token']) is not bool:raise ValueError('Invalid settings')
        if type(values['squats']) is not int or not 1<=values['squats']<=100000:raise ValueError('Invalid squat count')
        validate_tip_unit(values['unit'])
        currency=values['currency']
        if not isinstance(currency,str) or len(currency)!=3 or not currency.isascii() or not currency.isalpha():raise ValueError('Invalid currency')
        for key in ('token','channel'):
            if not isinstance(values[key],str) or len(values[key])>(8192 if key=='token' else 100):raise ValueError('Invalid credential')
        config={k:values[k] for k in ('enabled','unit','squats','currency','token','channel')}
        config['currency']=currency.upper()
        _,old=self._read(db,uid,source)
        for key in limits:
            if key in values or key in old:
                limit = values.get(key, old.get(key, 0))
                if type(limit) is not int or not 0 <= limit <= 100000:
                    raise ValueError('Invalid tip limit')
                config[key] = limit
        if 'rate_enabled' in old:
            config['rate_enabled'] = old['rate_enabled']
        config['token']='' if values['clear_token'] else values['token'] or old['token']
        if config['enabled'] and (not config['token'] or source=='streamelements' and not config['channel']):raise ValueError('Provider credentials required')
        self._write(db, uid, source, config)

    def receive(self, uid, source, revision, event_id, amount, currency, *, viewer=None):
        if type(event_id) not in (str, int) or not str(event_id).strip() or len(str(event_id)) > 200:
            return False
        try:
            amount = number(amount)
            if amount <= 0:
                return False
        except (InvalidOperation, ValueError):
            return False
        with self.store.connection(notify_uid=uid) as db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute('SELECT d.config FROM donation_settings d JOIN users u ON u.id=d.user_id '
                             'WHERE d.user_id=? AND d.source=? AND u.has_credentials=1', (uid, source)).fetchone()
            if not row or row['config'] != revision:
                return False  # Recheck inside the transaction, even between worker refreshes.
            config = self.decode_config(row['config'])
            rules=self.store.read_rules(db, uid)
            now = time.time()
            used = self._daily_total(db, uid, source, now) if config.get('daily_limit') else 0
            settlement = settle_tip(amount, currency, config, rules['trigger_mode'],
                                    source=source, bonuses=rules['bonuses'], daily_used=used)
            if settlement is None:
                return False
            delta = settlement.amount
            event_key = source + ':' + str(event_id).strip()
            if not self.store.insert_event_receipt(db, uid, event_key, source, delta, now):
                return False
            record_tip(db, uid, event_key, viewer, amount, currency, source, rules, settlement,
                       unit=config['unit'], reps=config['squats'] if config.get('rate_enabled', True) else 0)
            if not settlement.paid:
                return False
            self.store.apply_owed_delta(db, uid, delta)
            if delta > 0:
                self.store.record_support_viewer(db, uid, event_key, viewer)
                self.store.record_support_quantity(db, uid, event_key, amount, currency)
            return True

    def daily_total(self, uid, source, now):
        with self.store.connection() as db:
            return self._daily_total(db, uid, source, now)

    def receipt(self, uid, source, event_id):
        with self.store.connection() as db:
            row = db.execute(
                'SELECT amount, facts FROM event_receipts JOIN activity_ledger USING(user_id,event_key) '
                'WHERE user_id=? AND event_key=?', (uid, source + ':' + event_id)).fetchone()
        return (row['amount'], json.loads(row['facts'])) if row else None

    @staticmethod
    def _daily_total(db, uid, source, now):
        """Read under the receipt write lock so concurrent tips share one allowance."""
        zone = db.execute('SELECT timezone FROM broadcaster_rep_limits WHERE user_id=?', (uid,)).fetchone()
        start, end = local_day_bounds(now, zone[0] if zone else None)
        return db.execute('SELECT COALESCE(SUM(amount),0) FROM event_receipts '
                          'WHERE user_id=? AND kind=? AND created>=? AND created<? AND amount>0',
                          (uid, source, start, end)).fetchone()[0]
