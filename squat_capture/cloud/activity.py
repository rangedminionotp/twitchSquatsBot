"""Broadcaster-only explanations attached to the original event transaction."""
import hashlib
import re
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from squat_capture.cloud.debt_rules import active_rates, paid_support_enabled
from squat_capture.cloud.events import GIFT, CHEER, REDEMPTION, SUPPORTED
from squat_capture.cloud.subscription_rules import SUBSCRIPTION, RESUBSCRIPTION

PAGE_SIZE = 15
LABELS = {
    SUBSCRIPTION: 'Subscription', RESUBSCRIPTION: 'Resub', GIFT: 'Gift subs', CHEER: 'Bits',
    REDEMPTION: 'Channel Points', 'manual-prime-sub': 'Prime sub · Manual',
    'manual-leaderboard-resub': 'Resub · Manual', 'streamlabs': 'Streamlabs tip',
    'streamelements': 'StreamElements tip',
}
RESULTS = {'added': 'r.amount>0', 'forgiven': 'r.amount<0', 'skipped': 'r.amount=0'}
EVENT_TYPES = {'subs': (SUBSCRIPTION, RESUBSCRIPTION), 'gifts': (GIFT,), 'bits': (CHEER,),
               'points': (REDEMPTION,), 'tips': ('streamlabs', 'streamelements')}
FILTER_KEYS = EVENT_TYPES.keys() | RESULTS.keys() | {'manual'}


def _activity_filter(value):
    """Match any selected action and any selected result, before pagination."""
    if value == 'all':
        return '', []
    keys = [value] if isinstance(value, str) else value
    if (not isinstance(keys, list) or not 1 <= len(keys) <= len(FILTER_KEYS) or
            any(not isinstance(key, str) or key not in FILTER_KEYS for key in keys)):
        raise ValueError('Invalid activity filter')
    kinds = [kind for key, types in EVENT_TYPES.items() if key in keys for kind in types]
    actions = []
    if kinds:
        actions.append('r.kind IN (' + ','.join('?' for _ in kinds) + ')')
    if 'manual' in keys:
        actions.append("r.kind LIKE 'manual-%'")
    results = [condition for key, condition in RESULTS.items() if key in keys]
    return ''.join(' AND (' + ' OR '.join(group) + ')' for group in (actions, results) if group), kinds


def _save(db, uid, key, viewer, label, explanation, twitch_id=None, reward_kind=None):
    name = viewer.strip()[:100] if isinstance(viewer, str) else None
    if not isinstance(twitch_id, str) or not twitch_id.isdecimal():
        twitch_id = None
    db.execute('''INSERT INTO event_activity
                  (user_id,event_key,viewer,label,explanation,twitch_id,reward_kind)
                  VALUES(?,?,?,?,?,?,?)''', (uid, key, name or None, label, explanation, twitch_id, reward_kind))


def _support_rule(rules, kind, unit, reps, delta, paid, currency=''):
    if not paid:
        return 'Paid support disabled'
    parts = [f'Every {unit}{currency} → +{reps}'] if reps else []
    if kind == 'bits':
        bundle = active_rates(rules)['bits_bundle']
        if bundle:
            parts.insert(0, f"Bundles first · {rules['bits_bundle_unit']} → +{bundle}")
    for row in rules.get('bonuses', ()):
        if row['enabled'] and row['kind'] == kind:
            parts.append(f"Every {row['unit']}{currency} → +{row['reps']} bonus")
    if not parts:
        return 'Rule disabled'
    if not delta:
        parts.insert(0, 'Below threshold')
    return ' · '.join(parts)


def record_tip(db, uid, key, viewer, amount, currency, config, source, rules, delta, paid):
    reps = config['squats'] if config.get('rate_enabled', True) else 0
    rule = _support_rule(rules, source, config['unit'], reps, delta, paid, ' ' + currency)
    _save(db, uid, key, viewer, f'{LABELS[source]} · {amount} {currency}', rule)


def record_twitch(db, uid, notice, rules=None, change=None, reason=None):
    event = notice.event
    label = LABELS[notice.receipt_kind]
    reward_kind = None
    twitch_id = notice.support_viewer_id
    viewer = 'Anonymous' if notice.anonymous else notice.support_viewer
    if event.kind == 'reward':
        twitch_id = notice.viewer_id
        viewer = notice.support_viewer
        title = notice.reward_title
        if isinstance(title, str) and title.strip():
            label = title.strip()[:100]
        if rules is not None:
            name = None
            if event.reward_id:
                if event.reward_id == rules['fries_reward_id']:
                    name = 'fries'
                elif event.reward_id == rules['reward_id']:
                    name = 'reward'
            reward_kind = name
            if name == 'fries' and label == LABELS[REDEMPTION]:
                label = 'Feed the cat'
            if not name:
                reason = 'No matching squat rule'
            elif not reason:
                if change.queue_target:
                    reason = f'Queued challenge · {change.queue_target} reps'
                elif change.fries and not change.amount:
                    reason = 'No squats owed'
                elif not change.amount:
                    reason = 'Rule disabled'
                else:
                    sign = '−' if change.fries else '+'
                    reps = rules[name + '_reps']
                    reason = f"Every {rules[name + '_unit']} → {sign}{reps}"
                    if change.fries and -change.amount < reps:
                        reason += ' · Limited to squats owed'
    elif event.kind == 'subscription':
        if event.is_gift:
            label, reason = 'Gift received', 'Only the gift sender event counts'
        elif not reason:
            if not paid_support_enabled(rules['trigger_mode']):
                reason = 'Paid support disabled'
            elif not change.amount:
                reason = 'Rule disabled'
            else:
                reason = f"Every {rules['sub_unit']} → +{change.amount}"
    else:
        unit = 'Bits' if event.kind == 'bits' else ('gift sub' if event.quantity == 1 else 'gift subs')
        label = f'{event.quantity:,} {unit}'
        reason = _support_rule(rules, event.kind, rules[event.kind + '_unit'],
                               active_rates(rules)[event.kind], change.amount,
                               paid_support_enabled(rules['trigger_mode']))
    _save(db, uid, notice.key, viewer, label, reason, None if notice.anonymous else twitch_id, reward_kind)


def viewer_reference(uid, kind, name, twitch_id):
    """Channel-local filter and avatar seed. Never infer a Twitch account from a tip name."""
    if kind in SUPPORTED and twitch_id and twitch_id.isdecimal():
        identity = ('twitch', twitch_id)
    elif not name or name.casefold() in ('anonymous', 'viewer'):
        return None
    else:
        # Unlinked receipts can only be grouped by exact name within their source.
        identity = ('unlinked-twitch' if kind in SUPPORTED else kind, name.casefold())
    return hashlib.sha256('\0'.join((uid, *identity)).encode()).hexdigest()[:24]


def _entry(uid, row):
    kind = row['kind']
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
                reason=reason, source=kind, quantity=row['quantity'], reward_kind=row['reward_kind'])


class ActivityHistory:
    def __init__(self, store, avatars=None):
        self.store = store
        self.avatars = avatars

    def page(self, uid, month, viewer, filter_by, before, day='', viewer_ref='', calendar_year=None):
        if (not isinstance(viewer, str) or len(viewer) > 100 or
                not isinstance(viewer_ref, str) or (viewer_ref and (viewer or not re.fullmatch(r'[0-9a-f]{24}', viewer_ref))) or
                (calendar_year is not None and (type(calendar_year) is not int or
                 not 2000 <= calendar_year <= 2099 or day or month or before is not None)) or
                not isinstance(day, str) or (day and (month or not re.fullmatch(r'20[0-9]{2}-[0-9]{2}-[0-9]{2}', day))) or
                not isinstance(month, str) or (month and not re.fullmatch(r'20[0-9]{2}-(0[1-9]|1[0-2])', month))):
            raise ValueError('Invalid activity filter')
        conditions, kinds = _activity_filter(filter_by)
        # Keep ties together without exposing Twitch keys or cross-channel row IDs.
        offset = 0
        if before is not None:
            if (not isinstance(before, list) or len(before) != 2 or
                    type(before[0]) not in (int, float) or not 0 <= before[0] < 1e11 or
                    type(before[1]) is not int or not 1 <= before[1] <= 1000000):
                raise ValueError('Invalid activity cursor')
            offset = before[1]
        with self.store.connection() as db:
            db.execute('BEGIN')
            zone = db.execute('SELECT timezone FROM broadcaster_rep_limits WHERE user_id=?', (uid,)).fetchone()
            zone = ZoneInfo((zone and zone[0]) or 'UTC')
            sql = """SELECT r.rowid AS receipt_row,r.event_key,r.created,r.kind,r.amount,a.label,a.explanation,
                     CASE WHEN a.event_key IS NOT NULL THEN a.viewer
                          ELSE NULLIF(COALESCE(v.viewer,c.viewer,f.viewer),'Viewer') END AS name,
                     d.quantity,d.currency,a.reward_kind,
                     COALESCE(a.twitch_id,s.viewer_id,
                              CASE WHEN v.viewer_key LIKE 'twitch:%' THEN substr(v.viewer_key,8) END) AS twitch_id,
                     s.paired,c.target FROM event_receipts r
                     LEFT JOIN event_activity a USING(user_id,event_key)
                     LEFT JOIN support_receipt_viewers v USING(user_id,event_key)
                     LEFT JOIN support_receipt_details d USING(user_id,event_key)
                     LEFT JOIN challenges c USING(user_id,event_key)
                     LEFT JOIN fries_alerts f USING(user_id,event_key)
                     LEFT JOIN subscription_notices s USING(user_id,event_key)
                     WHERE r.user_id=?""" + conditions
            args = [uid, *kinds]
            if calendar_year or day or month:
                if calendar_year:
                    start, end = date(calendar_year, 1, 1), date(calendar_year + 1, 1, 1)
                else:
                    start = date.fromisoformat(day or month + '-01')
                    end = start + timedelta(days=1) if day else (start + timedelta(days=31)).replace(day=1)
                sql += ' AND r.created>=? AND r.created<?'
                args.extend(datetime.combine(d, time.min, zone).timestamp() for d in (start, end))
            query = viewer.strip().lstrip('@')
            if query:
                sql += ' AND instr(lower(name),lower(?))>0'
                args.append(query)
            if before:
                sql += ' AND r.created<=?'
                args.append(before[0])
            sql = 'SELECT * FROM (' + sql + ')'
            if viewer_ref:
                db.create_function('activity_viewer', 3, lambda *fields: viewer_reference(uid, *fields), deterministic=True)
                sql += ' WHERE activity_viewer(kind,name,twitch_id)=?'
                args.append(viewer_ref)
            if calendar_year:
                # Use the same channel-local dates and filters as the list, without pagination or avatars.
                db.create_function('activity_day', 1,
                                   lambda ts: datetime.fromtimestamp(ts, zone).date().isoformat(), deterministic=True)
                days = db.execute('SELECT DISTINCT activity_day(created) FROM (' + sql + ') ORDER BY 1', args)
                return dict(days=[row[0] for row in days], timezone=str(zone))
            rows = db.execute(sql + ' ORDER BY created DESC,receipt_row DESC LIMIT ? OFFSET ?',
                              [*args, PAGE_SIZE+1, offset]).fetchall()
        entries = [_entry(uid, row) for row in rows[:PAGE_SIZE]]
        if self.avatars:
            ids = [row['twitch_id'] if row['kind'] in SUPPORTED and (row['twitch_id'] or '').isdecimal()
                   else None for row in rows[:PAGE_SIZE]]
            images = self.avatars(uid, {value for value in ids if value})
            for entry, viewer_id in zip(entries, ids):
                if viewer_id in images:
                    entry['avatar'] = images[viewer_id]
        cursor = None
        if len(rows) > PAGE_SIZE:
            end = entries[-1]['created']
            ties = sum(item['created'] == end for item in entries)
            cursor = [end, ties + (offset if before and before[0] == end else 0)]
        return dict(entries=entries, before=cursor, timezone=str(zone))
