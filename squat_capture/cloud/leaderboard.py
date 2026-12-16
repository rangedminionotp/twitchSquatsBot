"""Rankings over the same signed receipts shown in Activity."""
import secrets
from datetime import datetime
from zoneinfo import ZoneInfo

from squat_capture.cloud.activity import PAGE_SIZE, RECEIPTS, RESULTS, activity_bounds, contribution_reference
from squat_capture.cloud.calendar_periods import week_start
from squat_capture.cloud.events import SUPPORTED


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
    identities = {}
    matches = set()
    query = search.strip().lstrip('@').casefold()
    for row in db.execute(sql + ' ORDER BY r.created DESC, r.rowid DESC', (uid, *bounds)):
        kind, name, identity = row['kind'], row['name'], row['twitch_id']
        ref = contribution_reference(uid, kind, name, identity)
        if not ref:
            continue  # Older receipts without attribution cannot identify a supporter.
        if ref not in totals:
            twitch = identity if kind in SUPPORTED and identity and identity.isdecimal() else None
            if twitch:
                identities[ref] = twitch
            totals[ref] = dict(viewer=name, viewer_ref=ref, twitch=bool(twitch),
                               anonymous=not twitch and name == 'Anonymous', **{metric: 0})
        elif name and not totals[ref]['viewer']:
            totals[ref]['viewer'] = name
        totals[ref][metric] += abs(row['amount'])
        if query and not public and query in (name or 'Twitch viewer').casefold():
            matches.add(ref)
    ordered = sorted(totals.values(), key=lambda p: (-p[metric], (p['viewer'] or '').casefold(), p['viewer_ref']))
    for rank, person in enumerate(ordered, 1):
        person['rank'] = rank
        person['viewer'] = person['viewer'] or 'Twitch viewer'
    if query and public:
        ordered = [person for person in ordered if query in person['viewer'].casefold()]
    elif query:
        ordered = [person for person in ordered if person['viewer_ref'] in matches]
    page = ordered[offset:offset + limit]
    profiles = {identities[p['viewer_ref']]: p for p in page if p['twitch']}
    return dict(leaders=page, total=len(ordered)), profiles


def resolve_profiles(avatars, uid, profiles):
    if avatars and profiles:
        images = avatars(uid, set(profiles))
        for identity, person in profiles.items():
            if identity in images:
                person['avatar'] = images[identity]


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
