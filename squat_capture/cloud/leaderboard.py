"""Rankings over the same signed receipts shown in Activity."""
import secrets
from datetime import datetime
from zoneinfo import ZoneInfo

from squat_capture.cloud.activity import PAGE_SIZE, RECEIPTS, RESULTS, activity_bounds, avatar_key, contribution_reference
from squat_capture.cloud.calendar_periods import week_start


def share_link(store, uid, action):
    """One opt-in public address per channel, independent of all overlay keys."""
    with store.connection() as db:
        if action == 'create':
            db.execute('INSERT INTO leaderboard_links(user_id,public_id) VALUES(?,?) '
                       'ON CONFLICT(user_id) DO NOTHING', (uid, secrets.token_urlsafe(24)))
        elif action == 'disable':
            db.execute('DELETE FROM leaderboard_links WHERE user_id=?', (uid,))
        elif action != 'status':
            raise ValueError('Unknown sharing action')
        row = db.execute('SELECT public_id FROM leaderboard_links WHERE user_id=?', (uid,)).fetchone()
        return {'path': '/leaderboard/' + row[0] if row else None}


def ranking(db, uid, bounds, metric='added', search='', offset=0, limit=PAGE_SIZE, *, public=False):
    sql = RECEIPTS + ' AND ' + RESULTS[metric]
    if bounds:
        sql += ' AND r.created>=? AND r.created<?'
    # Newest display name wins. Keep historical aliases searchable without splitting ranks.
    totals = {}
    unattributed = 0
    identities = {}
    matches = set()
    query = search.strip().lstrip('@').casefold()
    totals_only = not limit and not query and not public
    order = '' if totals_only else ' ORDER BY r.created DESC, r.rowid DESC'
    for row in db.execute(sql + order, (uid, *bounds)):
        kind, name, identity = row['kind'], row['name'], row['twitch_id']
        ref = contribution_reference(uid, kind, name, identity)
        if not ref:
            unattributed += abs(row['amount'])
            continue  # Older receipts without attribution cannot identify a supporter.
        if totals_only:
            totals[ref] = totals.get(ref, 0) + abs(row['amount'])
            continue
        if ref not in totals:
            key = avatar_key(kind, name, identity)
            if key:
                identities[ref] = key
            totals[ref] = dict(viewer=name, viewer_ref=ref, twitch=bool(key and key.isdecimal()),
                               anonymous=not key and name == 'Anonymous', **{metric: 0})
        elif name and not totals[ref]['viewer']:
            totals[ref]['viewer'] = name
        totals[ref][metric] += abs(row['amount'])
        if query and not public and query in (name or 'Twitch viewer').casefold():
            matches.add(ref)
    if totals_only:
        return dict(leaders=[], total=len(totals), ranked=sum(totals.values()), unattributed=unattributed), {}
    for person in totals.values():
        person['viewer'] = person['viewer'] or 'Twitch viewer'
    ordered = sorted(totals.values(), key=lambda p: (-p[metric], p['viewer'].casefold(), p['viewer_ref']))
    # Rank the full board before filtering or paging. Ties share the first position (1, 2, 2, 4).
    rank = 1
    for i, person in enumerate(ordered):
        if i and person[metric] != ordered[i-1][metric]:
            rank = i + 1
        person['rank'] = rank
    if query and public:
        ordered = [person for person in ordered if query in person['viewer'].casefold()]
    elif query:
        ordered = [person for person in ordered if person['viewer_ref'] in matches]
    page = ordered[offset:offset + limit]
    profiles = {}
    for person in page:
        key = identities.get(person['viewer_ref'])
        if key:
            profiles.setdefault(key, []).append(person)
    result = dict(leaders=page, total=len(ordered))
    if not public and not query:
        result.update(unattributed=unattributed, ranked=sum(p[metric] for p in ordered))
    return result, profiles


def resolve_profiles(avatars, uid, profiles):
    if avatars and profiles:
        images = avatars(uid, set(profiles))
        for identity, people in profiles.items():
            if identity in images:
                for person in people:
                    person['avatar'] = images[identity]
                    person['twitch'] = True


def leaderboard(store, uid, metric, period, search, offset, *, avatars=None, public=False):
    if (metric not in ('added', 'forgiven') or not isinstance(search, str) or len(search) > 100 or
            type(offset) is not int or offset < 0):
        raise ValueError('Invalid leaderboard filter')
    with store.connection() as db:
        db.execute('BEGIN')
        row = db.execute('SELECT timezone FROM broadcaster_rep_limits WHERE user_id=?', (uid,)).fetchone()
        zone = ZoneInfo((row and row[0]) or 'UTC')
        now = datetime.now(zone)
        dates = {}
        if period == 'today':
            dates['day'] = now.date().isoformat()
        elif period == 'week':
            dates['week'] = week_start(now.date()).isoformat()
        elif period == 'month':
            dates['month'] = now.strftime('%Y-%m')
        elif period == 'year':
            dates['year'] = now.year
        elif type(period) is int and 2000 <= period <= 2100:
            dates['year'] = period
        elif period != 'all':
            raise ValueError('Invalid leaderboard period')
        result, profiles = ranking(db, uid, activity_bounds(zone, **dates), metric, search, offset, public=public)
        if public:
            # Do not use the private Wrapped report (it also includes personal workouts).
            years = set()
            before = datetime(2101, 1, 1, tzinfo=zone).timestamp()
            while True:
                last = db.execute('SELECT MAX(created) FROM event_receipts WHERE user_id=? '
                                  'AND created<? AND amount<>0', (uid, before)).fetchone()[0]
                if not last or (year := datetime.fromtimestamp(last, zone).year) < 2000:
                    break
                years.add(year)
                before = datetime(year, 1, 1, tzinfo=zone).timestamp()
    resolve_profiles(avatars, uid, profiles)
    if public:
        fields = ('rank', 'viewer', 'anonymous', 'twitch', 'avatar', metric)
        leaders = [{key: p[key] for key in fields if key in p} for p in result['leaders']]
        return dict(leaders=leaders, total=result['total'], years=sorted(years, reverse=True))
    return dict(**result, dates=dates)
