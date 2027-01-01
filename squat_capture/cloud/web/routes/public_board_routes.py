"""Public leaderboard page and rate-limited, read-only results."""
import re
from urllib.parse import parse_qs

from squat_capture.cloud.web.routes.asset_routes import STATIC
from squat_capture.cloud.web.transport.http_safety import RateLimiter
from squat_capture.cloud.reports.leaderboard.leaderboard import leaderboard


def leaderboard_reader(boards, avatars):
    ranking_reads = RateLimiter()

    def shared_board(handler, parsed):
        match = re.fullmatch(r'(/api)?/leaderboard/([A-Za-z0-9_-]{32})', parsed.path)
        uid = boards.owner(match[2]) if match else None
        if uid is None:
            return handler.reply(404, b'This leaderboard link is unavailable.', 'text/plain; charset=utf-8')
        if not match[1]:
            return handler.reply(200, (STATIC / 'leaderboard.html').read_bytes(), 'text/html; charset=utf-8')
        if not ranking_reads.allow(uid, 600):
            return handler.reply(429, {'error': 'Please try again in a minute.'})
        try:
            args = parse_qs(parsed.query, keep_blank_values=True, max_num_fields=6)
            if args.keys() - {'period','metric','search','offset','category','timezone'} or any(len(v)!=1 for v in args.values()):
                raise ValueError
            filters = {key: values[0] for key, values in args.items()}
            period = filters.get('period', 'year')
            if re.fullmatch('[0-9]{4}', period):
                period = int(period)
            offset = filters.get('offset', '0')
            if not re.fullmatch('[0-9]{1,9}', offset):
                raise ValueError
            data = leaderboard(boards, uid, filters.get('metric','added'), period,
                               filters.get('search',''), int(offset), public=True,
                               avatars=avatars, public_id=match[2], category=filters.get('category','all'),
                               timezone=filters.get('timezone'))
        except PermissionError:
            return handler.reply(403, {'error':'Activity is not shared.'})
        except ValueError:
            return handler.reply(400, {'error':'Invalid leaderboard filter'})
        handler.reply(200, data, snapshot=True)

    return shared_board
