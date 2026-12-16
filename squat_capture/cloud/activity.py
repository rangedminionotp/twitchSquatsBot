"""Broadcaster-only explanations attached to the original event transaction."""
import hashlib
import json
import re
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from squat_capture.cloud import activity_audit
from squat_capture.cloud.bonus_rules import bonus_amount
from squat_capture.cloud.debt_rules import active_rates, paid_support_enabled
from squat_capture.cloud.events import GIFT, CHEER, REDEMPTION, SUPPORTED
from squat_capture.cloud.subscription_rules import SUBSCRIPTION, RESUBSCRIPTION

PAGE_SIZE = 25
LABELS = {
    'manual-adjustment': 'Balance adjustment',
    SUBSCRIPTION: 'Subscription', RESUBSCRIPTION: 'Resub', GIFT: 'Gift subs', CHEER: 'Bits',
    REDEMPTION: 'Channel Points', 'manual-prime-sub': 'Prime sub · Manual',
    'manual-leaderboard-resub': 'Resub · Manual', 'streamlabs': 'Streamlabs tip',
    'streamelements': 'StreamElements tip',
}
RESULTS = {'added': 'r.amount>0', 'forgiven': 'r.amount<0', 'skipped': 'r.amount=0'}
EVENT_TYPES = {'subs': (SUBSCRIPTION, RESUBSCRIPTION, 'manual-prime-sub', 'manual-leaderboard-resub'),
               'gifts': (GIFT,), 'bits': (CHEER,),
               'points': (REDEMPTION,), 'tips': ('streamlabs', 'streamelements')}
FILTER_KEYS = EVENT_TYPES.keys() | RESULTS.keys() | {'manual', 'sets'}
AVATAR_SOURCES = SUPPORTED | {'manual-prime-sub', 'manual-leaderboard-resub'}


def avatar_key(kind, name, twitch_id):
    """A photo lookup must never change receipt ownership or join people by name."""
    if kind not in AVATAR_SOURCES or (name or '').casefold() in ('anonymous', 'viewer'):
        return None
    if twitch_id:
        return twitch_id if twitch_id.isdecimal() else None
    if name and re.fullmatch(r'[A-Za-z0-9_]{1,25}', name):
        return 'login:' + name.lower()
    return None


def _activity_filter(value):
    """Match any selected action and any selected result, before pagination."""
    if value == 'all':
        return '', [], True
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
    if 'sets' in keys and not actions:
        actions.append('0')
    return (''.join(' AND (' + ' OR '.join(group) + ')' for group in (actions, results) if group),
            kinds, 'sets' in keys and not results)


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


def _facts(rules, kind, quantity, delta, unit, rate):
    # Store only the rate for this event. Never serialize a provider config or payload.
    bonuses = [dict(unit=b['unit'], reps=b['reps']) for b in rules.get('bonuses', ())
               if b['enabled'] and b['kind'] == kind]
    extra = bonus_amount(rules.get('bonuses', ()), kind, quantity) if delta > 0 else 0
    rule = dict(unit=unit, reps=rate, bonuses=bonuses, mode=rules['trigger_mode'])
    if kind == 'bits' and (bundle := active_rates(rules)['bits_bundle']):
        size = rules['bits_bundle_unit']
        rule['bundle'] = dict(unit=size, reps=bundle)
        # A legacy 1000 → 30 tier includes the 2 × 10 base when it is active.
        if rate and delta > 0:
            extra += (quantity // size) * max(0, bundle - size // unit * rate)
    if kind in ('fries', 'reward'):
        rule['daily_limit'] = rules['reward_daily_limit']
    return dict(quantity=str(quantity), rule=rule, base=delta-extra, bonus=extra)


def record_tip(db, uid, key, viewer, amount, currency, config, source, rules, delta, paid):
    reps = config['squats'] if config.get('rate_enabled', True) else 0
    rule = _support_rule(rules, source, config['unit'], reps, delta, paid, ' ' + currency)
    _save(db, uid, key, viewer, f'{LABELS[source]} · {amount} {currency}', rule)
    facts = _facts(rules, source, amount, delta, config['unit'], reps)
    activity_audit.event(db, uid, key, dict(facts, currency=currency))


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
    kind = reward_kind if event.kind == 'reward' else ('sub' if event.kind == 'subscription' else event.kind)
    quantity = event.quantity if kind in ('bits', 'gift') else 1
    facts = dict(quantity=str(quantity))
    if kind and rules:
        facts = _facts(rules, kind, quantity, change.amount, rules[kind + '_unit'], active_rates(rules)[kind])
    facts['occurred'] = notice.redeemed_at if event.kind == 'reward' else notice.notified_at
    if notice.subscription_tier in ('1000','2000','3000'):
        facts['tier'] = notice.subscription_tier
    activity_audit.event(db, uid, notice.key, facts)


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


# Activity and rankings must use the same identity, including on legacy receipts.
RECEIPTS = """SELECT r.rowid AS receipt_row,r.event_key,r.created,r.kind,r.amount,a.label,a.explanation,
    CASE WHEN a.event_key IS NOT NULL THEN a.viewer
         ELSE NULLIF(COALESCE(v.viewer,c.viewer,f.viewer),'Viewer') END AS name,
    d.quantity,d.currency,a.reward_kind,
    COALESCE(a.twitch_id,s.viewer_id,
             CASE WHEN v.viewer_key LIKE 'twitch:%' THEN substr(v.viewer_key,8) END) AS twitch_id,
    s.paired,c.target,a.restored_from FROM event_receipts r
    LEFT JOIN event_activity a USING(user_id,event_key)
    LEFT JOIN support_receipt_viewers v USING(user_id,event_key)
    LEFT JOIN support_receipt_details d USING(user_id,event_key)
    LEFT JOIN challenges c USING(user_id,event_key)
    LEFT JOIN fries_alerts f USING(user_id,event_key)
    LEFT JOIN subscription_notices s USING(user_id,event_key)
    WHERE r.user_id=?"""


def _timeline(uid, bounds, conditions, kinds):
    # Manual edits belong only to Activity. They never count as rewards in Wrapped or rankings.
    dates = ' AND r.created>=? AND r.created<?' if bounds else ''
    sql = """SELECT * FROM (
        SELECT e.*,l.owed_before,l.owed_after,l.facts FROM (""" + RECEIPTS + dates + """) e
        LEFT JOIN activity_ledger l ON l.user_id=? AND l.event_key=e.event_key
        UNION ALL
        SELECT -seq,'adjustment:'||seq,created,'manual-adjustment',owed_after-owed_before,
               NULL AS label,NULL AS explanation,NULL AS name,NULL AS quantity,NULL AS currency,
               NULL AS reward_kind,NULL AS twitch_id,NULL AS paired,NULL AS target,NULL AS restored_from,
               owed_before,owed_after,NULL AS facts
        FROM activity_ledger r WHERE r.user_id=? AND r.kind='adjustment'""" + dates + """
        ) r WHERE 1""" + conditions
    return sql, [uid, *bounds, uid, uid, *bounds, *kinds]


def _reconcile(db, uid, bounds, sql, args):
    from squat_capture.cloud.leaderboard import ranking
    # One read snapshot, all pages. Compare displayed receipts and grouped workouts
    # with the underlying totals used by Wrapped, not the current page or top three.
    activity = dict(db.execute("""SELECT
        COALESCE(SUM(MAX(amount,0)),0) AS added,COALESCE(SUM(MAX(-amount,0)),0) AS forgiven,
        COUNT(*) FILTER (WHERE owed_before IS NULL) AS legacy,
        COUNT(*) FILTER (WHERE name IS NULL) AS missing_names,
        COUNT(*) FILTER (WHERE amount=0 AND NOT COALESCE(paired,0) AND NOT COALESCE(target,0)
                         AND COALESCE(explanation,'')='' AND kind NOT LIKE 'manual-%') AS unexplained
        FROM (""" + sql + ") WHERE kind<>'manual-adjustment'", args).fetchone())
    dates = ' AND created>=? AND created<?' if bounds else ''
    added, forgiven = db.execute("""SELECT COALESCE(SUM(MAX(amount,0)),0),COALESCE(SUM(MAX(-amount,0)),0)
        FROM event_receipts WHERE user_id=?""" + dates, (uid, *bounds)).fetchone()
    completed = db.execute("SELECT COALESCE(SUM(reps),0) FROM broadcaster_rep_log WHERE user_id=?" +
                           (' AND recorded>=? AND recorded<?' if bounds else ''), (uid, *bounds)).fetchone()[0]
    activity['completed'] = db.execute("SELECT COALESCE(SUM(reps),0) FROM (" + _set_query(bounds) + ")",
                                       (uid, *bounds, uid)).fetchone()[0]
    activity['matches'] = (added, forgiven, completed) == (activity['added'],activity['forgiven'],activity['completed'])
    for metric in ('added', 'forgiven'):
        board, _ = ranking(db, uid, bounds, metric, limit=0)
        activity[metric+'_ranked'] = board['ranked']
        activity[metric+'_unknown'] = board['unattributed']
        activity['matches'] &= activity[metric] == board['ranked'] + board['unattributed']
    activity['balance'] = activity_audit.balance(db, uid)
    return activity


def contribution_reference(uid, kind, name, twitch_id):
    ref = viewer_reference(uid, kind, name, twitch_id)
    if not ref and name == 'Anonymous':
        # An aggregate of explicitly anonymous contributions, never a person's profile.
        return hashlib.sha256((uid + '\0anonymous').encode()).hexdigest()[:24]
    return ref


def activity_bounds(zone, year=None, month='', day='', week=''):
    if year:
        start, end = date(year, 1, 1), date(year + 1, 1, 1)
    elif week:
        start = date.fromisoformat(week)
        if start.weekday() != 0:
            raise ValueError('Week must start on Monday')
        end = start + timedelta(days=7)
    elif day or month:
        start = date.fromisoformat(day or month + '-01')
        end = start + timedelta(days=1) if day else (start + timedelta(days=31)).replace(day=1)
    else:
        return []
    return [datetime.combine(d, time.min, zone).timestamp() for d in (start, end)]


def _entry(uid, row):
    kind = row['kind']
    details = json.loads(row['facts']) if row['facts'] else {}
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


def _set_query(bounds):
    # Each accepted rep belongs to its channel-local day, including sets spanning midnight.
    # Apply the cursor *after* grouping so a set cannot reappear with a partial count.
    sql = """
        WITH daily AS (
            SELECT activity_day(recorded) AS day, challenge_seq, SUM(reps) AS reps,
                   MAX(recorded) AS created, MIN(rowid) AS first_log
            FROM broadcaster_rep_log WHERE user_id=? AND reps>0
    """
    if bounds:
        sql += ' AND recorded>=? AND recorded<?'
    sql += """
            GROUP BY day, challenge_seq
        ), numbered AS (
            SELECT *, COUNT(challenge_seq) OVER (PARTITION BY day ORDER BY first_log) AS ordinal
            FROM daily
        )
        SELECT n.*,r.status,r.accepted FROM numbered n
        LEFT JOIN capture_runs r ON r.challenge_seq=n.challenge_seq AND r.user_id=?
    """
    return sql


def _set_entry(uid, row):
    seq = row['challenge_seq']
    key = f"{uid}:{seq}:{row['day']}"
    return dict(id='set-'+hashlib.sha256(key.encode()).hexdigest()[:12],
                source='sets', created=row['created'], reps=row['reps'],
                number=row['ordinal'] if seq is not None else None,
                status=row['status'], split=bool(row['accepted'] and row['accepted'] > row['reps']))


def _activity_page(db, uid, sql, args, bounds, include_sets, before, offset):
    # Page the merged timeline, ordering sets first on ties. Keep the row keys private.
    timeline = 'SELECT created, 0 AS is_set, receipt_row AS sort_id FROM receipts'
    sources = 'WITH receipts AS (' + sql + ')'
    if include_sets:
        sources += ', workouts AS (' + _set_query(bounds) + ')'
        args.extend((uid, *bounds, uid))
        timeline += ' UNION ALL SELECT created, 1, first_log FROM workouts'
    sources += ', timeline AS (' + timeline + ')'
    total = db.execute(sources + ' SELECT COUNT(*) FROM timeline', args).fetchone()[0]
    if offset >= total:
        return [], total
    # Only materialize the requested entries in Python, including for deep links.
    selected = 'SELECT * FROM timeline' if include_sets else 'SELECT * FROM receipts'
    if before:
        selected += ' WHERE created<=?'
        args.append(before[0])
    order = 'is_set DESC, sort_id DESC' if include_sets else 'receipt_row DESC'
    selected += ' ORDER BY created DESC, ' + order + ' LIMIT ? OFFSET ?'
    args.extend((PAGE_SIZE + 1, offset))
    if not include_sets:
        return db.execute(sources + ' ' + selected, args).fetchall(), total
    query = sources + ', selected AS (' + selected + ''')
        SELECT p.is_set, p.created, r.*, w.* FROM selected p
        LEFT JOIN receipts r ON p.is_set=0 AND r.receipt_row=p.sort_id
        LEFT JOIN workouts w ON p.is_set=1 AND w.first_log=p.sort_id
        ORDER BY p.created DESC, p.is_set DESC, p.sort_id DESC'''
    return db.execute(query, args).fetchall(), total


class ActivityHistory:
    def __init__(self, store, avatars=None):
        self.store = store
        self.avatars = avatars

    def page(self, uid, month, viewer, filter_by, before, day='', viewer_ref='', calendar_year=None, year=None, offset=0, week=''):
        if (not isinstance(viewer, str) or len(viewer) > 100 or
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
        conditions, kinds, include_sets = _activity_filter(filter_by)
        include_sets = include_sets and not (viewer.strip() or viewer_ref)
        # Keep ties together without exposing Twitch keys or cross-channel row IDs.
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
            db.create_function('activity_day', 1,
                               lambda ts: datetime.fromtimestamp(ts, zone).date().isoformat(), deterministic=True)
            bounds = activity_bounds(zone, calendar_year or year, month, day, week)
            sql, args = _timeline(uid, bounds, conditions, kinds)
            query = viewer.strip().lstrip('@')
            if query:
                sql += ' AND instr(lower(name),lower(?))>0'
                args.append(query)
            sql = 'SELECT * FROM (' + sql + ')'
            if viewer_ref:
                db.create_function('activity_viewer', 3, lambda *fields: contribution_reference(uid, *fields), deterministic=True)
                sql += ' WHERE activity_viewer(kind,name,twitch_id)=?'
                args.append(viewer_ref)
            if calendar_year:
                # Use the same channel-local dates and filters as the list, without pagination or avatars.
                dates = 'SELECT DISTINCT activity_day(created) FROM (' + sql + ')'
                if include_sets:
                    dates += """ UNION SELECT activity_day(recorded) FROM broadcaster_rep_log
                                 WHERE user_id=? AND recorded>=? AND recorded<? AND reps>0"""
                    args.extend((uid, *bounds))
                return dict(days=[row[0] for row in db.execute(dates+' ORDER BY 1', args)], timezone=str(zone))
            workout = None
            if day and include_sets:
                workout = dict(db.execute("""SELECT COUNT(DISTINCT challenge_seq) AS sets,
                        COALESCE(SUM(reps),0) AS reps, COUNT(*)>COUNT(challenge_seq) AS ungrouped
                        FROM broadcaster_rep_log WHERE user_id=? AND recorded>=? AND recorded<? AND reps>0""",
                        (uid, *bounds)).fetchone())
            audit = _reconcile(db, uid, bounds, sql, args) if filter_by == 'all' and include_sets else None
            page, total = _activity_page(db, uid, sql, args, bounds, include_sets, before, offset)
        entries = []
        profiles = {}
        for row in page[:PAGE_SIZE]:
            if include_sets and row['is_set']:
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
        return dict(entries=entries, total=total, before=cursor, timezone=str(zone), workout=workout, audit=audit)
