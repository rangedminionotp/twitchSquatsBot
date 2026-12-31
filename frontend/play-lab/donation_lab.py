"""Offline Streamlabs adapter. Only stdin/stdout, only a disposable local store."""
import json
import re
import sys
import tempfile
import time
from decimal import Decimal
from pathlib import Path
from uuid import UUID

from cryptography.fernet import Fernet

from squat_capture.cloud.daily_reps import DailyReps
from squat_capture.cloud.donation_workers import TenantSupport
from squat_capture.cloud.donations import Donations
from squat_capture.cloud.rep_rules import local_day_bounds
from squat_capture.cloud.reward_rates import RewardConflict, RewardSettings
from squat_capture.cloud.reward_repository import RewardRepository
from squat_capture.cloud.store import Store
from squat_capture.squat_rates import MAX_OWED

SOURCE = 'streamlabs'
ZONE = 'America/Los_Angeles'
PROFILE = json.loads(Path(__file__).with_name('profile.json').read_text(encoding='utf-8'))
CHANNEL = PROFILE['channel']
# Explicitly supplied by the broadcaster. Never derive a payee from viewer input.
TIP_PAGE = f'https://streamlabs.com/{CHANNEL}/tip'


class Lab:
    def __init__(self):
        self.folder = tempfile.TemporaryDirectory()
        self.store = Store(Path(self.folder.name) / 'play.sqlite3', Fernet.generate_key())
        self.tips = Donations(self.store)
        self.repository = RewardRepository(self.store.connection, self.tips)
        self.settings = RewardSettings(self.repository)

    def channel(self, key):
        uid = str(UUID(key).int)
        with self.store.connection() as db:
            known = db.execute('SELECT 1 FROM users WHERE id=?', (uid,)).fetchone()
        if not known:
            self.store.login(dict(user_id=uid, login=CHANNEL), {'access_token': 'local-only'})
            DailyReps(self.store, time.time).save(uid, 0, ZONE)
            self.store.save_rules(uid, dict(self.store.rules(uid), trigger_mode='both'))
            defaults = self.tips.public(uid)[SOURCE]
            self.tips.save(uid, SOURCE, dict(enabled=True, unit=defaults['unit'], squats=defaults['squats'],
                currency='USD', token='offline-placeholder', channel='', clear_token=False))
        return uid

    def snapshot(self, uid):
        data = self.settings.read(uid)
        tip = data['donations'][SOURCE]
        rules = data['rules']
        now = time.time()
        used = self.tips.daily_total(uid, SOURCE, now)
        return dict(channel=CHANNEL, url=TIP_PAGE, revision=data['rules_revision'], max_event=MAX_OWED,
                    rate={k: tip[k] for k in ('enabled','unit','squats','currency','rate_enabled',
                                              'per_tip_limit','daily_limit')},
                    mode=rules['trigger_mode'], used=used, expires=local_day_bounds(now, ZONE)[1]*1000,
                    bonuses=[b for b in rules['bonuses'] if b['kind']==SOURCE])

    def edit(self, uid, draft):
        # Same validated writes as Donations and Reward rules, in one local transaction.
        with self.repository.transaction(uid, edit=True) as channel:
            rules, _ = channel.read()
            mode = draft['mode']
            if mode not in ('both', 'paid', 'points'):
                raise ValueError()
            bonuses = [b for b in rules['bonuses'] if b['kind'] != SOURCE]
            bonuses.extend(dict(kind=SOURCE, unit=row['unit'], reps=row['reps'], enabled=row['enabled'])
                           for row in draft['bonuses'])
            rate = draft['rate']
            base = dict(unit=rate['unit'], squats=rate['squats'], currency='USD')
            channel.configure(SOURCE, dict(base, enabled=rate['enabled'], token='', clear_token=False,
                channel='', per_tip_limit=rate['per_tip_limit'], daily_limit=rate['daily_limit']))
            channel.save(dict(rules, trigger_mode=mode, bonuses=bonuses),
                         {SOURCE:dict(base, rate_enabled=rate['rate_enabled'])})

    def lookup(self, uid, event_id, amount):
        if not isinstance(amount, str) or not re.fullmatch(r'[0-9]{1,7}(?:\.[0-9]{1,2})?', amount):
            raise ValueError()
        if not PROFILE['support']['tiers'][0]['min'] <= Decimal(amount) <= PROFILE['support']['maximum']:
            raise ValueError()
        event_id = str(UUID(event_id))
        stored = self.tips.receipt(uid, SOURCE, event_id)
        if not stored:
            return None
        added, facts = stored
        if Decimal(facts['quantity']) != Decimal(amount):
            raise ValueError()
        return dict(id=event_id, quantity=amount, added=added, base=facts['base'],
                    bonus=facts['bonus'], capped='uncapped' in facts)

    def simulate(self, uid, event_id, amount):
        event_id = str(UUID(event_id))
        revision, config = self.tips.read(uid, SOURCE)
        if not config['enabled'] or self.store.rules(uid)['trigger_mode']=='points':
            raise ValueError()
        # Never start the network worker. Only its normal parser is used.
        parser = TenantSupport(self.tips, uid, SOURCE, revision, config)
        parser.streamlabs({'type':'donation', 'message':[dict(id=event_id, amount=amount,
                           currency='USD', name=PROFILE['viewer'])]})
        receipt = self.lookup(uid, event_id, amount)
        if not receipt:
            raise ValueError()
        return receipt

    def call(self, body):
        uid = self.channel(body['id'])
        before = self.snapshot(uid)
        if body['action']=='read':
            return dict(settings=before)
        if body['action']=='simulate':
            receipt = self.lookup(uid, body['event'], body['amount'])
            if receipt:
                return dict(settings=before, receipt=receipt)
        if body.get('revision')!=before['revision']:
            raise RewardConflict()
        receipt = None
        if body['action']=='edit':
            self.edit(uid, body['draft'])
        elif body['action']=='simulate':
            receipt = self.simulate(uid, body['event'], body['amount'])
        else:
            raise ValueError()
        return dict(settings=self.snapshot(uid), receipt=receipt)


if __name__=='__main__':
    lab = Lab()
    for line in sys.stdin:
        try:
            result = lab.call(json.loads(line))
        except RewardConflict:
            result = {'rejected':True, 'error':'Rules changed. Refresh and try again.'}
        except (KeyError, ValueError, AttributeError, TypeError, ArithmeticError):
            result = {'rejected':True, 'error':'Check the amount, rules and limits.'}
        except Exception:
            result = {'error':'The local Donations service is unavailable.'}
        print(json.dumps(result,allow_nan=False), flush=True)

