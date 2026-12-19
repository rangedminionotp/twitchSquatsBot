"""Standalone monthly guard for the Exerfries Render web service."""
import hashlib
import hmac
import json
import math
import os
import re
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener

SITE = 'https://exerfries.onrender.com'
REPO = 'rangedminionotp/twitchSquatsBot'
RENDER = 'https://api.render.com/v1'
UTC = timezone.utc


def now():
    return datetime.now(UTC)


def parse(value):
    return datetime.fromisoformat(value.replace('Z', '+00:00')).astimezone(UTC)


def month(date):
    return date.strftime('%Y-%m')


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def request(url, token=None, method='GET'):
    headers = {'Accept': 'application/json', 'User-Agent': 'Exerfries-budget/1'}
    if token:
        headers['Authorization'] = 'Bearer ' + token
    req = Request(url, method=method, headers=headers)
    with build_opener(NoRedirect).open(req, timeout=12) as response:
        if method == 'POST':
            if response.status != 202:
                raise RuntimeError('Unexpected Render response')
            return
        return json.load(response)


def render_limit(rows, start):
    # Render returns one hourly total series plus its components, with the
    # unit on the series. Never add the breakdown to the total.
    totals = [row for row in rows if any(
        label['field'] == 'trafficSource' and label['value'] == 'total'
        for label in row['labels'])]
    if not totals:
        return False
    if len(totals) != 1 or totals[0].get('unit') != 'mb':
        raise ValueError('Unexpected Render bandwidth series')
    samples = {}
    for point in totals[0]['values']:
        at, amount = parse(point['timestamp']), float(point['value'])
        if not math.isfinite(amount) or amount < 0:
            raise ValueError('Invalid traffic reading')
        if month(at) == month(start) and at <= start:
            samples[at] = amount
    return math.fsum(samples.values()) >= 5120 * 0.95


def at_limit():
    # /rules is small and tagged only at PUBLIC (95%) or EMERGENCY (98%).
    # Ordinary 503s and platform errors are never shutdown signals.
    req = Request(SITE + '/rules', headers={'Cache-Control': 'no-cache'})
    try:
        with build_opener(NoRedirect).open(req, timeout=12) as r:
            if r.status != 200:
                raise RuntimeError('Unexpected public page response')
            return False
    except HTTPError as e:
        if (e.code == 503 and e.headers.get('X-Exerfries-Paused') == '1'
                and e.read(128) == b'Temporarily paused for bandwidth protection.'):
            return True
        raise


class Guard:
    def __init__(self, service_id, token, github):
        if not re.fullmatch('srv-[a-z0-9]+', service_id) or not token or not github:
            raise ValueError('Guard credentials or target missing')
        self.sid, self.token, self.github = service_id, token, github
        self.base = RENDER + '/services/' + service_id

    def service(self):
        s = request(self.base, self.token)
        if (s['id'] != self.sid or s['name'] != 'exerfries' or s['type'] != 'web_service'
                or s['serviceDetails']['url'].rstrip('/') != SITE):
            raise RuntimeError('Unexpected Render service, stopping')
        return s

    def metric_hit(self, start):
        beginning = start.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        if start - beginning < timedelta(hours=1):
            return False
        query = urlencode({'resource': self.sid, 'startTime': beginning.strftime('%Y-%m-%dT%H:%M:%SZ')})
        return render_limit(request(RENDER + '/metrics/bandwidth-sources?' + query, self.token), start)

    def last_pause(self):
        query = urlencode({'type': 'service_suspended', 'limit': 1,
                           'startTime': (now() - timedelta(days=34)).strftime('%Y-%m-%dT%H:%M:%SZ')})
        data = request(self.base + '/events?' + query, self.token)
        if not data:
            return None
        e = data[0]['event']
        if e['serviceId'] != self.sid or e['type'] != 'service_suspended':
            raise RuntimeError('Wrong Render event')
        return e

    def receipt(self, event):
        # Sign the exact suspension. A public artifact never contains credentials
        # or Render event details. A new manual pause always gets a new ID.
        data = '|'.join([self.sid, event['id'], event['timestamp']]).encode()
        tag = hmac.new(self.token.encode(), data, hashlib.sha256).hexdigest()
        return 'budget-pause-' + tag

    def recorded(self, event):
        name = self.receipt(event)
        url = f'https://api.github.com/repos/{REPO}/actions/artifacts?name={name}'
        rows = request(url, self.github)['artifacts']
        return any(r['name'] == name and not r['expired']
                   and r['workflow_run']['head_branch'] == 'main' for r in rows)

    def suspend(self, start, before):
        # Recheck state immediately before writing. Never retry uncertain POSTs.
        if not active(self.service()) or month(now()) != month(start):
            return
        request(self.base + '/suspend', self.token, 'POST')
        for delay in (1, 2, 4, 8, 15, 20):
            time.sleep(delay)
            e = self.last_pause()
            if not e or (before and e['id'] == before['id']):
                continue
            if not start - timedelta(seconds=5) <= parse(e['timestamp']) <= now() + timedelta(seconds=5):
                raise RuntimeError('Unrelated pause event')
            if self.service()['suspended'] == 'suspended':
                print('Render confirmed the monthly pause.')
                return self.receipt(e)
        raise RuntimeError('Pause not confirmed. Check Render before resuming manually.')

    def resume(self, e):
        state = self.service()
        if not eligible(state) or self.last_pause() != e:
            raise RuntimeError('Suspension changed. Refusing resume.')
        request(self.base + '/resume', self.token, 'POST')
        for delay in (5, 10, 15, 20, 30, 30, 30):
            time.sleep(delay)
            try:
                if active(self.service()) and request(SITE + '/health').get('ok') is True:
                    print('Render resumed. Health check passed.')
                    return
            except OSError:
                continue
        raise RuntimeError('Resume requested. Verify health in Render.')

    def run(self, apply):
        state = self.service()
        start = now()
        if active(state):
            try:
                hit = at_limit()
            except OSError:
                # A generic outage is not a signal. An independent provider
                # reading above budget is still actionable during an outage.
                if not self.metric_hit(start):
                    raise
                hit = True
            if not hit:
                hit = self.metric_hit(start)
            print('Exerfries running. At 95% cutoff:', hit)
            if hit and apply:
                return self.suspend(start, self.last_pause())
            return
        e = self.last_pause()
        if not eligible(state) or not e:
            print('Unmanaged suspension. No action.')
            return
        pause = parse(e['timestamp'])
        if month(start) <= month(pause):
            print('Still within the suspension month.')
            return
        if month(start.replace(day=1) - timedelta(days=1)) != month(pause):
            print('Stale suspension. No action.')
            return
        if not self.recorded(e):
            print('No matching guard receipt. Leaving service suspended.')
            return
        print('Eligible for monthly resume.')
        if apply:
            self.resume(e)


def active(state):
    return state['suspended'] == 'not_suspended' and not state['suspenders']


def eligible(state):
    return state['suspended'] == 'suspended' and state['suspenders'] == ['user']


def automatic(env):
    event = env.get('GITHUB_EVENT_NAME')
    fallback = event == 'repository_dispatch' and env.get('GITHUB_ACTOR') == REPO.split('/')[0]
    clock = (event == 'workflow_dispatch' and env.get('GITHUB_ACTOR') == 'github-actions[bot]'
             and env.get('SOURCE') == 'clock' and env.get('CLOCK') == '1'
             and env.get('GITHUB_RUN_ATTEMPT') == '1')
    return (event == 'schedule' or fallback or clock) and env.get('ENABLED') == '1'


if __name__ == '__main__':
    env = os.environ
    if env['GITHUB_REPOSITORY'] != REPO or env['GITHUB_REF'] != 'refs/heads/main':
        raise SystemExit('Only the production repository default branch is allowed.')
    apply = automatic(env)
    print('Mode:', 'automatic' if apply else 'read only')
    guard = Guard(env['SERVICE_ID'], env['GUARD_KEY'], env['GH_TOKEN'])
    receipt = guard.run(apply)
    if not apply:
        guard.last_pause()
        guard.recorded({'id': 'read-only-probe', 'timestamp': '2000-01-01T00:00:00Z'})
        print('Monitor: event history and artifact index accessible.')
    if receipt:
        Path('paused.txt').write_text('Monthly guard suspension confirmed.\n')
        with open(env['GITHUB_OUTPUT'], 'a') as f:
            print('receipt=' + receipt, file=f)
    if apply and env.get('GITHUB_RUN_ATTEMPT') == '1':
        with open(env['GITHUB_OUTPUT'], 'a') as f:
            print('automatic_success=true', file=f)
