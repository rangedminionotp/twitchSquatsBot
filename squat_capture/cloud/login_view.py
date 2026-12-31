"""Allowlisted navigation hints only. Never deserialize a command or arbitrary URL."""
import re
from urllib.parse import urlencode, parse_qsl

from squat_capture.cloud.dashboard_paths import DASHBOARD_PATHS
from squat_capture.cloud.token_hash import digest


def scoped_cookie(name, state):
    return name + '_' + digest(state)[:20]


def host_page(path):
    page, _, search = path.partition('?')
    if page not in DASHBOARD_PATHS and page != '/camera':
        return '/'
    keys = {'type','category','period','day','year','week','month','start','end',
            'event','viewer','page','offset'}
    filters = [(k,v) for k,v in parse_qsl(search[:512]) if k in keys and len(v) <= 100]
    return page + ('?' + urlencode(filters) if filters else '')


def login_view(query, purpose):
    if query.get('flow') != ['welcome']:
        return None
    if purpose == 'admin':
        return {'page': host_page(query.get('next', ['/'])[0])}
    if purpose != 'viewer':
        return None
    view = {'tab': 'play'}
    for key, pattern in {
        'tab': 'play|support|discover|home',
        'channel': '[a-zA-Z0-9_]{1,32}',
        'find': '@?[a-zA-Z0-9_]{1,32}',
        'move': '[a-zA-Z0-9_-]{1,40}',
        'review': 'earn|redeem|join',
        'reward': '[a-zA-Z0-9_-]{1,64}',
        'round': '[1-9][0-9]{0,9}',
        'price': '[0-9]{1,9}',
    }.items():
        values = query.get(key, [])
        if len(values) == 1 and re.fullmatch(pattern, values[0]):
            view[key] = values[0]
    if not view.get('channel') or view['tab'] != 'play':
        view.pop('review', None)
    return view


def return_url(view, status, onboarding=False):
    if 'page' in view:
        if status != 'ok':
            return '/?' + urlencode({'login': status})
        if onboarding:
            return '/?' + urlencode({'setup': 'channel', 'next': host_page(view['page'])})
        return host_page(view['page'])
    if view['tab'] == 'home':
        return '/' if status == 'ok' else '/?' + urlencode({'login': status})
    params = {k: v for k, v in view.items() if k != 'tab'}
    if status != 'ok':
        for key in ('review', 'reward', 'round', 'price'):
            params.pop(key, None)
    return '/viewer?' + urlencode(dict(params, login=status)) + '#' + view['tab']
