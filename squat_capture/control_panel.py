"""Control page and explicitly allowlisted static assets."""
from pathlib import Path
import re
from squat_capture.ui_templates import render_view

STATIC_ROOT = Path(__file__).resolve().parent.parent / "static"
REACT_ENTRY = STATIC_ROOT.parent / 'frontend/dist/app.js'
REACT_URL = '/assets/react/app.js'
CONTROL_HTML = render_view(STATIC_ROOT / "control/index.html")
POPUP_HTML = render_view(STATIC_ROOT / "capture/index.html")
CAMERA_FEED_HTML = render_view(STATIC_ROOT / "capture/feed.html")
OVERLAY_HTML = render_view(STATIC_ROOT / "overlay/index.html")
REFRESH_HTML = render_view(STATIC_ROOT / "overlay/refresh.html")


def react_asset(path, entry):
    """Serve only the entry and Vite's flat, content-hashed JS chunks."""
    if path == REACT_URL:
        return entry if entry.is_file() else None
    match = re.fullmatch(r'/assets/react/chunks/([A-Za-z0-9_-]+-[A-Za-z0-9_-]{8}\.js)', path)
    if not match:
        return None
    chunk = entry.parent / 'chunks' / match[1]
    return chunk if entry.is_file() and chunk.is_file() else None


def react_page(html, *, surface=''):
    """Keep the working legacy page available on checkouts without a JS build."""
    if not REACT_ENTRY.is_file():
        return html
    html = re.sub(r'<script type="module" src="[^"]+"></script>', '', html)
    tag = ' data-surface="local-overlay"' if surface == 'local-overlay' else ''
    mount = f'<div id="react-root"{tag}></div><script type="module" src="{REACT_URL}"></script>'
    html = re.sub(r'(<body[^>]*>)', lambda match: match[0] + mount + '<div id="legacy-overlay">', html, count=1)
    return html.replace('</body>', '</div></body>', 1)


def render_refresh_page(values):
    """Legacy first-frame snapshot; markup, CSS and scripts live in web files."""
    return re.sub(r"%([A-Za-z_][A-Za-z_()]*)%", lambda match: str(values.get(match[1], match[0])), REFRESH_HTML)


ASSETS = {
    '/static/control/mascot.png': ('control/mascot.png', 'image/png'),
    '/static/control/squat-cat.png': ('control/squat-cat.png', 'image/png'),
    '/static/control/squat-cat-original.svg': ('control/squat-cat-original.svg', 'image/svg+xml'),
    '/static/control/js/squat-cat.js': ('control/js/squat-cat.js', 'text/javascript; charset=utf-8'),
    '/static/capture/squat-detector.mjs': ('capture/squat-detector.mjs', 'text/javascript; charset=utf-8'),
    '/static/control/js/features/onboarding.js': ('control/js/features/onboarding.js', 'text/javascript; charset=utf-8'),
    "/static/capture/capture.css": ("capture/capture.css", "text/css; charset=utf-8"),
    "/static/capture/capture.js": ("capture/capture.js", "text/javascript; charset=utf-8"),
    "/static/capture/monitor.js": ("capture/monitor.js", "text/javascript; charset=utf-8"),
    "/static/capture/resourceProvider/monitor.js": ("capture/resourceProvider/monitor.js", "text/javascript; charset=utf-8"),
    "/static/capture/feed.js": ("capture/feed.js", "text/javascript; charset=utf-8"),
    "/static/capture/feed-peer.js": ("capture/feed-peer.js", "text/javascript; charset=utf-8"),
    "/static/capture/feed-publisher.js": ("capture/feed-publisher.js", "text/javascript; charset=utf-8"),
    "/static/overlay/overlay.css": ("overlay/overlay.css", "text/css; charset=utf-8"),
    "/static/overlay/overlay.js": ("overlay/overlay.js", "text/javascript; charset=utf-8"),
    "/static/overlay/refresh.css": ("overlay/refresh.css", "text/css; charset=utf-8"),
    "/static/overlay/refresh.js": ("overlay/refresh.js", "text/javascript; charset=utf-8"),
    "/static/capture/camera.css": ("capture/camera.css", "text/css; charset=utf-8"),
    "/static/shared/config.js": ("shared/config.js", "text/javascript; charset=utf-8"),
    '/static/js/state.js': ('control/js/state.js', 'text/javascript; charset=utf-8'),
    '/static/js/features/status.js': ('control/js/features/status.js', 'text/javascript; charset=utf-8'),
    "/static/css/tokens.css": ("control/css/tokens.css", "text/css; charset=utf-8"),
    "/static/css/components.css": ("control/css/components.css", "text/css; charset=utf-8"),
    "/static/css/layout.css": ("control/css/layout.css", "text/css; charset=utf-8"),
    "/static/js/api.js": ("control/js/api.js", "text/javascript; charset=utf-8"),
    "/static/js/render.js": ("control/js/render.js", "text/javascript; charset=utf-8"),
    "/static/js/features/challenge.js": ("control/js/features/challenge.js", "text/javascript; charset=utf-8"),
    "/static/js/features/camera.js": ("control/js/features/camera.js", "text/javascript; charset=utf-8"),
    "/static/js/features/setup.js": ("control/js/features/setup.js", "text/javascript; charset=utf-8"),
    "/static/js/features/activity.js": ("control/js/features/activity.js", "text/javascript; charset=utf-8"),
    "/static/js/features/progress.js": ("control/js/features/progress.js", "text/javascript; charset=utf-8"),
    "/static/js/features/support.js": ("control/js/features/support.js", "text/javascript; charset=utf-8"),
    "/static/js/features/twitch.js": ("control/js/features/twitch.js", "text/javascript; charset=utf-8"),
    "/static/js/features/rewards.js": ("control/js/features/rewards.js", "text/javascript; charset=utf-8"),
    "/static/js/features/league.js": ("control/js/features/league.js", "text/javascript; charset=utf-8"),
    "/static/js/app.js": ("control/js/app.js", "text/javascript; charset=utf-8"),
}
# Canonical control URLs and old /static/js, /static/css aliases share files.
ASSETS.update({
    "/static/" + relative: (relative, mime)
    for relative, mime in list(ASSETS.values())
})

def static_asset(path):
    """Never expose config files or arbitrary filesystem paths."""
    entry = ASSETS.get(path)
    if entry is None:
        return None
    relative, content_type = entry
    resolved = (STATIC_ROOT / relative).resolve()
    if not resolved.is_relative_to(STATIC_ROOT.resolve()):
        return None
    try:
        return resolved.read_bytes(), content_type
    except OSError:
        return None
