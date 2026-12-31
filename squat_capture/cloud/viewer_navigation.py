"""Public navigation for the one configured community, independent of viewer identity."""
import re

from squat_capture.cloud.debt_rules import active_rates, paid_support_enabled


def public_rates(rules, tip):
    # Project only effective base amounts, never IDs, tokens or connection settings.
    rates = active_rates(rules)
    visible = set()
    if paid_support_enabled(rules['trigger_mode']):
        visible.update(('sub','gift','bits','bits_bundle'))
    if rules['trigger_mode'] not in ('paid','legacy') and rules['reward_id']:
        visible.add('reward')
    if rules['fries_reward_id']:
        visible.add('fries')
    result = [{'kind': key, 'unit': rules.get(key + '_unit', 1),
               'squats': -amount if key == 'fries' else amount}
              for key, amount in rates.items() if key in visible and amount]
    if tip and tip['enabled'] and tip['rate_enabled'] and paid_support_enabled(rules['trigger_mode']):
        result.append({'kind':'tip', 'unit':tip['unit'], 'currency':tip['currency'],
                       'squats':tip['squats'], 'limit':tip['per_tip_limit'], 'daily':tip['daily_limit']})
    return result


def viewer_navigation(settings, boards, store, donations=None):
    def links(data):
        owner = settings.community_owner_id
        channel = data.get('channel')
        if not owner or not channel:
            return data
        navigation = {}
        if settings.viewer_share_board:
            share = boards.share_link(owner, 'status')
            if share['path']:
                navigation['board'] = share['path']
                navigation['activity'] = share['activity']
                profile = store.profile(owner)
                if profile and profile['login'] == channel:
                    navigation['owed'] = profile['owed']
        # Never guess the payee, take a destination from the browser or expose tokens.
        url = settings.viewer_tip_url
        if (url and re.fullmatch(r'[A-Za-z0-9_]+', channel)
                and url == f'https://streamlabs.com/{channel.lower()}/tip'):
            navigation['support'] = url
        if getattr(settings, 'viewer_share_rules', False):
            tip = donations.public(owner)['streamlabs'] if donations and 'support' in navigation else None
            navigation['rates'] = public_rates(store.rules(owner), tip)
        return {**data, 'navigation': navigation} if navigation else data
    return links
