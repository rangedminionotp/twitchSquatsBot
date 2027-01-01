"""HTTP transfer policy for allowlisted public files and private snapshots."""
import gzip
import hashlib
import json
import sqlite3
from functools import lru_cache

from squat_capture.cloud.web.traffic.bandwidth import MEDIA


def start_events(request):
    request.send_response(200)
    request.send_header('Content-Type', 'text/event-stream')
    request.send_header('Cache-Control', 'no-store, no-transform')
    request.send_header('X-Accel-Buffering', 'no')
    request.send_header('Referrer-Policy', 'no-referrer')
    request.send_header('X-Content-Type-Options', 'nosniff')
    request.send_header('Connection', 'close')
    if not request.traffic.charge(320):
        request._headers_buffer.clear()
        request.paused()
        raise ConnectionAbortedError()
    request.end_headers()


def send_event(request, packet):
    if not request.traffic.charge(len(packet) + 32):
        raise ConnectionAbortedError()
    request.wfile.write(packet)


def json_bytes(body):
    return json.dumps(body, separators=(',', ':')).encode()


def validator(body):
    return 'W/"' + hashlib.sha256(body).hexdigest() + '"'


def matches(headers, tag):
    return any(value.strip().removeprefix('W/') in ('*', tag.removeprefix('W/'))
               for value in headers.get('If-None-Match', '').split(','))


def accepts_gzip(headers):
    for entry in headers.get('Accept-Encoding', '').lower().split(','):
        coding, _, options = entry.partition(';')
        if coding.strip() == 'gzip':
            if not options:
                return True
            name, _, value = options.partition('=')
            try:
                return name.strip() == 'q' and 0 < float(value) <= 1
            except ValueError:
                return False
    return False


@lru_cache(maxsize=64)
def _asset(path, mtime_ns, size, compress):
    # Keep the expensive WASM encoding out of repeat requests. Keys only come
    # from the static allowlist, never raw URLs, cookies or query parameters.
    raw = path.read_bytes()
    encoded = gzip.compress(raw, compresslevel=4, mtime=0) if compress else None
    return validator(raw), raw, (encoded if encoded and len(encoded) < len(raw) else None)


def asset_response(request, path, mime, *, immutable=False, compact=None):
    budget = request.download_budget
    stat = path.stat()
    # Select before hashing so a cached original cannot validate a different rendition.
    if (compact is not None and budget.large(mime, stat.st_size)
            and request.traffic.level() == MEDIA and compact.is_file()):
        path = compact
        stat = path.stat()
    compress = stat.st_size >= 1024 and mime.startswith(('text/', 'application/wasm', 'image/svg+xml'))
    tag, raw, encoded = _asset(path, stat.st_mtime_ns, stat.st_size, compress)
    headers = [('ETag', tag)]
    if encoded:
        headers.append(('Vary', 'Accept-Encoding'))
    if immutable:
        policy = 'public, max-age=31536000, immutable'
    elif mime.startswith(('image/', 'font/', 'video/', 'audio/')):
        policy = 'public, max-age=86400'
    else:
        # Unversioned entry points must pick up the next deploy immediately.
        policy = 'public, no-cache'
    if matches(request.headers, tag):
        return request.reply(304, mime=mime, headers=headers, cache=policy)
    if encoded and accepts_gzip(request.headers):
        headers.append(('Content-Encoding', 'gzip'))
        raw = encoded
    if budget.large(mime, stat.st_size):
        request.cutoff = MEDIA
    if budget.protects(mime, stat.st_size):
        try:
            retry = budget.reserve(len(raw))
        except sqlite3.Error:
            return request.reply(503, headers=[('Retry-After', '60')])
        if retry:
            return request.reply(429, headers=[('Retry-After', str(retry))])
    return request.reply(200, raw, mime, headers=headers, cache=policy)
