"""Rank the full filtered population before searching or paginating."""
from squat_capture.cloud.reports.shared.receipt_identity import PAGE_SIZE, avatar_key, contribution_reference
from squat_capture.cloud.reports.shared.receipt_queries import RESULTS, report_receipts
from squat_capture.cloud.reports.leaderboard.ranking_details import add_contribution, contribution_rows


def ranking(db, uid, bounds, metric='added', search='', offset=0, limit=PAGE_SIZE, *, public=False,
            include_credits=False):
    receipts, args = report_receipts(uid, bounds, include_credits=include_credits)
    sql = 'SELECT * FROM (' + receipts + ') r WHERE ' + RESULTS[metric]
    if public:
        sql = ('SELECT e.*, l.facts FROM (' + sql + ') e LEFT JOIN activity_ledger l '
               'ON l.user_id=? AND l.event_key=e.event_key')
        args = (*args, uid)
    # Newest display name wins. Keep historical aliases searchable without splitting ranks.
    totals = {}
    unattributed = 0
    identities = {}
    contributions = {}
    matches = set()
    query = search.strip().lstrip('@').casefold()
    totals_only = not limit and not query and not public
    order = ' ORDER BY e.created DESC, e.receipt_row DESC' if public else ' ORDER BY r.created DESC, r.receipt_row DESC'
    if totals_only:
        order = ''
    for row in db.execute(sql + order, args):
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
        if public:
            add_contribution(contributions.setdefault(ref, {}), row)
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
    if public:
        # Only the attributable rows that viewers can see, across every page.
        summary = dict(supporters=len(ordered), squats=sum(p[metric] for p in ordered))
    if query and public:
        ordered = [person for person in ordered if query in person['viewer'].casefold()]
    elif query:
        ordered = [person for person in ordered if person['viewer_ref'] in matches]
    page = ordered[offset:offset + limit]
    profiles = {}
    for person in page:
        if public:
            person['breakdown'] = contribution_rows(contributions[person['viewer_ref']])
        key = identities.get(person['viewer_ref'])
        if key:
            profiles.setdefault(key, []).append(person)
    result = dict(leaders=page, total=len(ordered))
    if public:
        result['summary'] = summary
    if not public and not query:
        result.update(unattributed=unattributed, ranked=sum(p[metric] for p in ordered))
    return result, profiles
