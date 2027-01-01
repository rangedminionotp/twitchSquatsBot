"""Validate broadcaster filters and assemble activity entries without storage access."""
import hashlib
import json
import re

from squat_capture.cloud.reports.activity.activity_labels import LABELS
from squat_capture.cloud.reports.shared.receipt_identity import PAGE_SIZE, avatar_key, viewer_reference
from squat_capture.cloud.integrations.twitch.eventsub.events import GIFT, CHEER, REDEMPTION


def _entry(uid, row):
    kind = row['kind']
    if kind == 'new_year_penalty':
        return dict(id=hashlib.sha256(row['event_key'].encode()).hexdigest()[:12],
                    created=row['created'], viewer='Exerfries / System', event=row['label'],
                    source=kind, amount=row['amount'], reason=row['explanation'], viewer_ref=None,
                    details=dict(before=row['owed_before'], after=row['owed_after'], system=True))
    details = json.loads(row['facts']) if row['facts'] else {}
    if row['sub_months']:
        details['subscription_months'] = row['sub_months']
    if row['report_only']:
        details['report_only'] = True
    if row['owed_before'] is not None:
        details.update(before=row['owed_before'], after=row['owed_after'])
    label = row['label'] or LABELS.get(kind, 'Other event')
    reason = row['explanation']
    if not reason:
        if kind == REDEMPTION and row['amount'] < 0:
            label = 'Feed the cat'
        if row['quantity']:
            if kind in (GIFT, CHEER):
                unit = 'Bits' if kind == CHEER else ('gift sub' if row['quantity'] == '1' else 'gift subs')
                label = f"{row['quantity']} {unit}"
            elif row['currency']:
                label += f" · {row['quantity']} {row['currency']}"
        if kind.startswith('manual-'):
            reason = 'Manually recorded'
        elif row['paired'] and not row['amount']:
            reason = 'Paired subscription notification'
        elif row['target'] and not row['amount']:
            reason = f"Queued challenge · {row['target']} reps"
        else:
            reason = 'Rule details not recorded' if row['amount'] else 'Reason not recorded'
    return dict(id=hashlib.sha256(row['event_key'].encode()).hexdigest()[:12],
                created=row['created'], viewer=row['name'], event=label, amount=row['amount'],
                viewer_ref=viewer_reference(uid, kind, row['name'], row['twitch_id']),
                anonymous=kind in (GIFT, CHEER) and row['name'] == 'Anonymous' and not row['twitch_id'],
                reason=reason, source=kind, quantity=details.get('quantity', row['quantity']),
                reward_kind=row['reward_kind'], details=details, recovered=bool(row['restored_from']))


def _set_entry(uid, row):
    seq = row['challenge_seq']
    key = f"{uid}:{seq}:{row['day']}"
    # Keep the day subtotal separate from the full set for midnight splits.
    return dict(id='set-'+hashlib.sha256(key.encode()).hexdigest()[:12],
                source='sets', created=row['created'], reps=row['reps'],
                target=row['set_target'], set_reps=row['accepted'],
                number=row['ordinal'] if seq is not None else None,
                status=row['status'], split=bool(row['accepted'] and row['accepted'] > row['reps']))


class ActivityHistory:
    def __init__(self, queries, avatars=None):
        self.queries = queries
        self.avatars = avatars

    def page(self, uid, month, viewer, filter_by, before, day='', viewer_ref='', calendar_year=None, year=None,
             offset=0, week='', start='', end='', timezone=None):
        if (not isinstance(viewer, str) or len(viewer) > 100 or
                not isinstance(start, str) or not isinstance(end, str) or
                ((start or end) and (year or calendar_year or month or day or week or
                    not all(re.fullmatch(r'20[0-9]{2}-[0-9]{2}-[0-9]{2}', d) for d in (start,end)))) or
                not isinstance(week, str) or (week and (day or month or year or calendar_year or
                    not re.fullmatch(r'20[0-9]{2}-[0-9]{2}-[0-9]{2}', week))) or
                type(offset) is not int or not 0 <= offset <= 2**53-1 or
                (offset and (before is not None or calendar_year is not None)) or
                (year is not None and (type(year) is not int or not 2000 <= year <= 2100 or day or month or calendar_year)) or
                not isinstance(viewer_ref, str) or (viewer_ref and (viewer or not re.fullmatch(r'[0-9a-f]{24}', viewer_ref))) or
                (calendar_year is not None and (type(calendar_year) is not int or
                 not 2000 <= calendar_year <= 2099 or day or month or before is not None)) or
                not isinstance(day, str) or (day and (month or not re.fullmatch(r'20[0-9]{2}-[0-9]{2}-[0-9]{2}', day))) or
                not isinstance(month, str) or (month and not re.fullmatch(r'20[0-9]{2}-(0[1-9]|1[0-2])', month))):
            raise ValueError('Invalid activity filter')
        # Keep ties together without exposing Twitch keys or cross-channel row IDs.
        if before is not None:
            if (not isinstance(before, list) or len(before) != 2 or
                    type(before[0]) not in (int, float) or not 0 <= before[0] < 1e11 or
                    type(before[1]) is not int or not 1 <= before[1] <= 1000000):
                raise ValueError('Invalid activity cursor')
            offset = before[1]
        report = self.queries.timeline(uid, year=year, month=month, day=day, week=week,
            viewer=viewer, viewer_ref=viewer_ref, filter_by=filter_by, calendar_year=calendar_year,
            before=before, offset=offset, start=start, end=end, timezone=timezone)
        if calendar_year:
            return report
        page = report['page']
        entries = []
        profiles = {}
        for row in page[:PAGE_SIZE]:
            if row['is_set']:
                entries.append(_set_entry(uid, row))
                continue
            entry = _entry(uid, row)
            entries.append(entry)
            key = avatar_key(row['kind'], row['name'], row['twitch_id'])
            if key:
                profiles.setdefault(key, []).append(entry)
        if self.avatars and profiles:
            images = self.avatars(uid, set(profiles))
            for key, items in profiles.items():
                if key in images:
                    for item in items:
                        item['avatar'] = images[key]
        cursor = None
        if len(page) > PAGE_SIZE:
            end = entries[-1]['created']
            ties = sum(item['created'] == end for item in entries)
            cursor = [end, ties + (offset if before and before[0] == end else 0)]
        return dict(entries=entries, before=cursor, total=report['total'], timezone=report['timezone'],
                    workout=report['workout'], audit=report['audit'])
