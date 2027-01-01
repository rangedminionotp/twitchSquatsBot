"""Extract membership observations. Neither source is a payment receipt."""
import csv
from datetime import datetime
from io import StringIO
import re

from squat_capture.cloud.live.challenges.rep_rules import ChallengeConflict


def badge_months(uid, event):
    if (event.get('broadcaster_user_id') != uid or event.get('chatter_user_id') == uid
            or event.get('source_broadcaster_user_id') not in (None, uid)):
        return
    viewer = event.get('chatter_user_id')
    if not isinstance(viewer, str) or not viewer.isdecimal():
        return
    values = set()
    for badge in event.get('badges') or []:
        if not isinstance(badge, dict) or badge.get('set_id') not in ('subscriber', 'founder'):
            continue
        value = badge.get('info')
        if isinstance(value, str) and re.fullmatch('[1-9][0-9]{0,4}', value) and int(value) <= 12000:
            values.add(int(value))
    if len(values) == 1:
        return viewer, values.pop()


def subscriber_report(text):
    """Validate the whole export before writing anything. Never use Subscribe Date as a charge date."""
    if not isinstance(text, str) or len(text) > 2_000_000 or '\x00' in text:
        raise ChallengeConflict('Choose a Twitch subscriber CSV up to 2 MB.')
    try:
        rows = csv.DictReader(StringIO(text.lstrip('\ufeff'), newline=''), strict=True)
        headers = rows.fieldnames or []
        required = {'Username', 'Tenure', 'Current Tier', 'Sub Type', 'Free Trial', 'Subscribe Date'}
        if len(headers) != len(set(headers)) or not required.issubset(headers):
            raise ValueError()
        entries = {}
        for row in rows:
            login = row['Username'].strip().lower()
            kind = row['Sub Type'].strip().lower()
            trial = row['Free Trial'].strip().lower()
            if (None in row or None in row.values() or login in entries or
                    not re.fullmatch('[a-z0-9_]{1,25}', login) or trial not in ('true', 'false')
                    or kind not in ('recurring', 'prime', 'gift') or len(entries) >= 20000):
                raise ValueError()
            if kind == 'gift' or trial == 'true':
                entries[login] = None
                continue
            tier = {'tier 1':'1000', 'tier 2':'2000', 'tier 3':'3000'}[row['Current Tier'].strip().lower()]
            if not re.fullmatch('[0-9]{1,5}', row['Tenure']) or not 1 <= int(row['Tenure']) <= 12000:
                raise ValueError()
            datetime.fromisoformat(row['Subscribe Date'].replace('Z', '+00:00'))
            entries[login] = (tier, int(row['Tenure']))
        if not entries:
            raise ValueError()
        return entries
    except (AttributeError, ValueError, KeyError, csv.Error):
        raise ChallengeConflict('Use an unedited Twitch subscriber list with unique usernames and valid months.') from None
