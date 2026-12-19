"""HTTP transfer policy for allowlisted public files and private snapshots."""
import gzip
import hashlib
from functools import lru_cache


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


def asset_response(request, path, mime, *, immutable=False):
    stat = path.stat()
    compress = stat.st_size >= 1024 and mime.startswith(('text/', 'application/wasm', 'image/svg+xml'))
    tag, raw, encoded = _asset(path, stat.st_mtime_ns, stat.st_size, compress)
    headers = [('ETag', tag)]
    if encoded:
        headers.append(('Vary', 'Accept-Encoding'))
    if immutable:
        policy = 'public, max-age=31536000, immutable'
    elif mime.startswith(('image/', 'font/', 'video/')):
        policy = 'public, max-age=86400'
    else:
        # Unversioned entry points must pick up the next deploy immediately.
        policy = 'public, no-cache'
    if matches(request.headers, tag):
        return request.reply(304, mime=mime, headers=headers, cache=policy)
    if encoded and accepts_gzip(request.headers):
        headers.append(('Content-Encoding', 'gzip'))
        raw = encoded
    return request.reply(200, raw, mime, headers=headers, cache=policy)
