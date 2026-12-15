"""Free and Pro. Only the Stripe sandbox is accepted in this release."""
import logging
import threading
import time
from urllib.parse import urlsplit

import requests

from squat_capture.cloud.rep_rules import ChallengeConflict
from squat_capture.cloud.studio import is_pro


class Plans:
    def __init__(self, store, settings):
        self.store = store
        self.owner = settings.community_owner_id
        self.key = settings.stripe_test_key
        self.price = settings.stripe_price
        self.enabled = bool(self.key.startswith('sk_test_') and self.price.startswith('price_'))
        self.back = settings.origin + '/dashboard#integrations'
        self.stopping = threading.Event()

    def renew(self):
        # Only refresh established subscriptions. Checkout returns sync separately.
        with self.store.connection() as db:
            due = db.execute("""SELECT user_id FROM memberships WHERE customer IS NOT NULL
                             AND paid_until>0 AND paid_until<=?""",(time.time()+1200,)).fetchall()
        for row in due:
            if self.stopping.is_set():
                break
            try:
                self.refresh(row[0])
            except ChallengeConflict:
                # Don't change the cached expiry when the provider is unavailable.
                continue

    def start(self):
        if not self.enabled:
            return
        def run():
            while not self.stopping.is_set():
                try:
                    self.renew()
                except Exception:
                    logging.warning('Could not refresh test subscriptions')
                self.stopping.wait(300)
        threading.Thread(target=run,daemon=True,name='sandbox-subscriptions').start()

    def stop(self):
        self.stopping.set()

    def register(self, actions):
        actions.command('/api/plans/grant', self.grant, fields=('login','enabled'))
        actions.command('/api/plans/sync', self.refresh)
        actions.command('/api/plans/checkout', self.checkout)

    def public(self, uid):
        with self.store.connection() as db:
            row = db.execute('SELECT customer IS NOT NULL,paid_until FROM memberships WHERE user_id=?',(uid,)).fetchone()
            return {'pro':is_pro(db,uid), 'owner':uid==self.owner, 'sandbox':self.enabled,
                    'linked':bool(row and row[0]),'subscribed':bool(row and row[1]>time.time())}

    def grant(self, uid, login, enabled):
        if uid != self.owner or not self.owner:
            raise ChallengeConflict('Owner access required.')
        if not isinstance(login,str) or not login or type(enabled) is not bool:
            raise ValueError()
        with self.store.connection(notify_uid=None) as db:
            db.execute('BEGIN IMMEDIATE')
            users = db.execute('SELECT id FROM users WHERE login=? COLLATE NOCASE AND has_credentials=1',
                               (login.strip().lstrip('@'),)).fetchall()
            if len(users)!=1:
                raise ChallengeConflict('Enter one registered broadcaster login.')
            target = users[0][0]
            db.execute('INSERT INTO memberships(user_id,granted) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET granted=excluded.granted',
                       (target,enabled))
        self.store.overlay_updates.notify(target)
        return {'granted':enabled}

    def stripe(self, path, params, *, read=False, key=None):
        if not self.enabled:
            raise ChallengeConflict('Stripe test mode is not configured.')
        headers = {'Authorization':'Bearer '+self.key}
        if key:
            headers['Idempotency-Key'] = key
        try:
            response = requests.request('GET' if read else 'POST','https://api.stripe.com/v1/'+path,
                                        headers=headers, timeout=4, allow_redirects=False,
                                        **({'params':params} if read else {'data':params}))
            response.raise_for_status()
            payload = response.json()
            if not isinstance(payload,dict) or payload.get('livemode'):
                raise ValueError()
            return payload
        except (requests.RequestException,ValueError):
            raise ChallengeConflict('Stripe test mode is unavailable. Try again later.') from None

    def customer(self, uid):
        with self.store.connection() as db:
            row = db.execute('SELECT customer FROM memberships WHERE user_id=?',(uid,)).fetchone()
            return row[0] if row else None

    def refresh(self, uid):
        customer = self.customer(uid)
        if not customer:
            raise ChallengeConflict('No Stripe customer.')
        subs = self.stripe('subscriptions',{'customer':customer, 'status':'active','limit':100},read=True)
        active = any(s.get('customer')==customer and s.get('status')=='active' and
                     any(i.get('price',{}).get('id')==self.price for i in s['items']['data'])
                     for s in subs.get('data',[]))
        with self.store.connection(notify_uid=uid) as db:
            db.execute('UPDATE memberships SET paid_until=? WHERE user_id=? AND customer=?',
                       (time.time()+3600 if active else 0,uid,customer))
        return self.public(uid)

    def checkout(self, uid):
        customer = self.customer(uid)
        if not customer:
            customer = self.stripe('customers',{'metadata[twitch]':uid},key='exerfries-customer-'+uid).get('id')
            if not isinstance(customer,str) or not customer.startswith('cus_'):
                raise ChallengeConflict('Customer unavailable.')
            with self.store.connection() as db:
                db.execute('INSERT INTO memberships(user_id,customer) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET customer=excluded.customer',
                           (uid, customer))
        if self.refresh(uid)['subscribed']:
            session = self.stripe('billing_portal/sessions', {'customer':customer,'return_url':self.back})
        else:
            session = self.stripe('checkout/sessions', {
                'customer':customer,'mode':'subscription','line_items[0][price]':self.price,
                'line_items[0][quantity]':1,'success_url':self.back,'cancel_url':self.back,
            },key=f'exerfries-checkout-{uid}-{int(time.time()//1800)}')
        url = session.get('url','')
        parsed = urlsplit(url)
        if parsed.scheme!='https' or parsed.netloc not in ('checkout.stripe.com','billing.stripe.com'):
            raise ChallengeConflict('Checkout unavailable.')
        return {'url':url}
