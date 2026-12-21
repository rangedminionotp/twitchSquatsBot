"""Per-tenant donation connectors, reusing the local provider transport only."""
import json
import threading
import time
from decimal import InvalidOperation

from squat_capture.cloud.debt_rules import donation_change
from squat_capture.cloud.rep_rules import local_day_bounds
from squat_capture.cloud.activity_records import record_tip
from squat_capture.cloud.bonus_rules import PROVIDERS, validate_tip_unit
from squat_capture.squat_rates import DEFAULT_SQUATS_PER_USD, number
from squat_capture.support_events import SupportService, SUPPORT_DEFAULTS



class Donations:
    def __init__(self, store):
        self.store=store
        with store.connection() as db:
            db.execute('CREATE TABLE IF NOT EXISTS donation_settings(user_id TEXT NOT NULL REFERENCES users(id),source TEXT NOT NULL,config BLOB NOT NULL,PRIMARY KEY(user_id,source))')

    def read(self, uid, source):
        if source not in PROVIDERS:raise ValueError('Unknown donation provider')
        with self.store.connection() as db:
            return self._read(db, uid, source)

    def _read(self, db, uid, source):
        row=db.execute('SELECT config FROM donation_settings WHERE user_id=? AND source=?',(uid,source)).fetchone()
        if not row:
            limits = {'per_tip_limit': 100} if source == 'streamlabs' else {}
            return None, {**limits, 'enabled': False, 'unit': '1', 'squats': DEFAULT_SQUATS_PER_USD,
                          'currency': 'USD', 'token': '', 'channel': ''}
        return row['config'],json.loads(self.store.cipher.decrypt(row['config']))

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
            row=db.execute('SELECT config FROM donation_settings WHERE user_id=? AND source=?',(uid,source)).fetchone()
            if not row or row['config']!=revision:return False  # stale worker cannot add after reconfiguration
            config=json.loads(self.store.cipher.decrypt(row['config']))
            rules=self.store.read_rules(db, uid)
            change = donation_change(amount, currency, config, rules['trigger_mode'],
                                     source=source, bonuses=rules['bonuses'])
            if change is None:
                return False
            delta, paid = change
            now = time.time()
            # Read and credit under the same lock, including concurrent deliveries.
            if delta and config.get('daily_limit'):
                zone = db.execute('SELECT timezone FROM broadcaster_rep_limits WHERE user_id=?', (uid,)).fetchone()
                start, end = local_day_bounds(now, zone[0] if zone else None)
                used = db.execute('SELECT COALESCE(SUM(amount),0) FROM event_receipts '
                                  'WHERE user_id=? AND kind=? AND created>=? AND created<? AND amount>0',
                                  (uid, source, start, end)).fetchone()[0]
                delta = min(delta, max(0, config['daily_limit'] - used))
            event_key = source + ':' + str(event_id).strip()
            if not self.store.insert_event_receipt(db, uid, event_key, source, delta, now):
                return False
            record_tip(db, uid, event_key, viewer, amount, currency, config, source, rules, delta, paid)
            if not paid:
                return False
            self.store.apply_owed_delta(db, uid, delta)
            if delta > 0:
                self.store.record_support_viewer(db, uid, event_key, viewer)
                self.store.record_support_quantity(db, uid, event_key, amount, currency)
            return True


class TenantSupport(SupportService):
    def __init__(self, repository, uid, source, revision, values):
        config=dict(SUPPORT_DEFAULTS)
        for key,value in values.items():config[source+'_'+key]=('1' if value else '0') if key=='enabled' else str(value)
        super().__init__(config,None,lambda *_:None)
        self.repository,self.uid,self.source,self.revision=repository,uid,source,revision

    def add(self, source, event_id, amount=1, currency=None, *, viewer=None):
        if source==self.source:
            self.repository.receive(self.uid,source,self.revision,event_id,amount,currency,viewer=viewer)

    def close(self):
        with self._lock:
            for _,stop in self._workers.values():stop.set()


class DonationWorkers:
    def __init__(self, repository):
        self.repository=repository;self.workers={};self.stopping=threading.Event();self.thread=None
        self.lock=threading.RLock()

    def tick(self):
        wanted=set()
        with self.lock:
            for uid in self.repository.store.credential_users():
                for source in PROVIDERS:
                    revision,config=self.repository.read(uid,source)
                    key=(uid,source);previous=self.workers.get(key)
                    if not config['enabled']:
                        continue
                    wanted.add(key)
                    if previous and previous.revision==revision:continue
                    if previous:previous.close()
                    worker=TenantSupport(self.repository,uid,source,revision,config)
                    self.workers[key]=worker;worker.start()
            for key in set(self.workers)-wanted:self.workers.pop(key).close()

    def status(self, uid):
        with self.lock:
            return {source:self.workers[(uid,source)].status[source] if (uid,source) in self.workers else 'Disabled / awaiting sync' for source in PROVIDERS}

    def start(self):
        def run():
            while not self.stopping.is_set():
                try:self.tick()
                except Exception:pass  # never log provider credentials/URLs
                self.stopping.wait(15)
        self.thread=threading.Thread(target=run,daemon=True,name='cloud-donations');self.thread.start()

    def stop(self):
        self.stopping.set()
        if self.thread:self.thread.join(timeout=2)
        with self.lock:
            for worker in self.workers.values():worker.close()
