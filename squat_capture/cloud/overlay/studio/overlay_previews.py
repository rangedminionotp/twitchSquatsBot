"""Short-lived animation signals for existing Browser Sources."""
from decimal import Decimal
import secrets
import time
from threading import Lock

from squat_capture.cloud.rewards.rules.debt_rules import DebtEvent, event_change, settle_tip
from squat_capture.cloud.overlay.studio.overlay_design import GIFT_TIERS, SET_CLIPS, SUB_CLIPS
from squat_capture.cloud.overlay.studio.studio_schema import TRIGGERS
from squat_capture.cloud.auth.token_hash import digest

# Manual sends use a monotonic lifetime, independent of receipt timestamps.
PREVIEW_LIFETIME_SECONDS = 8
GIFT_PREVIEWS = {'stretcher': 5, **GIFT_TIERS}


class OverlayPreviews:
    def __init__(self, overlay_hash, clock=time.monotonic, *, rules, notify=None, rewards=None):
        self.rewards = rewards
        self.rules = rules
        self.overlay_hash = overlay_hash
        self.notify = notify
        self.clock = clock
        self.lock = Lock()
        self.pending = {}

    def publish(self, uid, animation, kind='auto'):
        if animation not in ('surprise', 'fries', *GIFT_PREVIEWS, *SUB_CLIPS, *SET_CLIPS):
            raise ValueError('Invalid preview animation')
        quantity = GIFT_PREVIEWS.get(animation)
        if kind == 'gift' and animation in SUB_CLIPS:
            quantity = 5
        if kind not in ('auto', 'gift') or (kind == 'gift' and not quantity):
            raise ValueError('Invalid preview kind')
        key = self.overlay_hash(uid)
        if key is None:
            raise ValueError('Create an Overlay URL first')
        preview = {'id': secrets.token_urlsafe(12), 'animation': animation}
        if animation in SUB_CLIPS or quantity:
            # Quote the saved rules without recording an event or advancing a batch.
            event = DebtEvent('subscription')
            if quantity:
                event = DebtEvent('gift', quantity=quantity)
                preview['quantity'] = quantity
            preview['added'] = event_change(event, self.rules(uid), owed=0).amount
        return self._send(uid, key, preview)

    def saved_rule(self, studio, uid, revision, rule_id, tier_id, clip):
        key = self.overlay_hash(uid)
        saved = studio.public(uid)
        if not key or saved['revision'] != revision:
            raise ValueError('Reload the saved overlay first')
        doc = saved['theme'].get('template', {})
        rule = next((r for r in doc.get('rules', []) if r['id'] == rule_id and r['enabled']), None)
        tier = rule and next((t for t in rule['tiers'] if t['id'] == tier_id), None)
        if not tier:
            raise ValueError('Unknown alert')
        action = tier['action']
        if (clip not in action['props']['picks'] if action['type'] == 'clip' else clip is not None):
            raise ValueError('Unknown clip')
        kind = rule['trigger']['type']
        quantity = tier['min']
        preview = dict(id=secrets.token_urlsafe(12), rule=rule_id, tier=tier_id, clip=clip,
                       kind=kind, quantity=quantity, viewer='Preview')
        definition = TRIGGERS[kind]
        provider = definition.get('tipProvider')
        reward = definition.get('rewardKey')
        if provider and self.rewards:
            snapshot = self.rewards(uid)
            tip = snapshot['donations'][provider]
            rules = snapshot['rules']
            quote = settle_tip(Decimal(str(quantity)), tip['currency'], dict(tip, enabled=True),
                               rules['trigger_mode'], source=provider, bonuses=rules['bonuses'])
            preview.update(currency=tip['currency'], added=quote.amount if quote else 0)
        elif reward:
            event = DebtEvent('subscription' if reward == 'sub' else reward, quantity=quantity)
            preview['added'] = event_change(event, self.rules(uid), owed=0).amount
        return self._send(uid, key, preview)

    def _send(self, uid, key, preview):
        with self.lock:
            now = self.clock()
            self.pending = {key: item for key, item in self.pending.items() if item[0] > now}
            self.pending[key] = (now + PREVIEW_LIFETIME_SECONDS, preview)
        if self.notify:
            self.notify(uid)
        return {'queued': True}

    def current(self, token):
        key = digest(token)
        with self.lock:
            item = self.pending.get(key)
            if item is None:
                return None
            expires, preview = item
            if expires <= self.clock():
                del self.pending[key]
                return None
            return preview
