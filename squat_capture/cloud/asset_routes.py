"""Resolve public files only. Transfer owns compression, caching and download budgets."""
import re
from pathlib import Path

from squat_capture.cloud.studio_schema import MEDIA
from squat_capture.cloud.transfer import asset_response
from squat_capture.control_panel import react_asset

STATIC = Path(__file__).resolve().parents[2] / 'static' / 'cloud'
SHARED_UI = {
    '/static/control/css/tokens.css': 'control/css/tokens.css',
    '/static/control/css/components.css': 'control/css/components.css',
    '/static/control/css/layout.css': 'control/css/layout.css',
    '/static/control/squat-cat.png': 'control/squat-cat.png',
    '/static/control/squat-cat-original.svg': 'control/squat-cat-original.svg',
    '/static/control/mascot.png': 'control/mascot.png',
    '/static/capture/camera.css': 'capture/camera.css',
    '/static/capture/feed.js': 'capture/feed.js',
    '/static/capture/feed-peer.js': 'capture/feed-peer.js',
    '/static/capture/feed-publisher.js': 'capture/feed-publisher.js',
}

CLOUD_ASSETS = {
    '/assets/Exerfries-Squat-Inspector.webp',
    '/assets/Exerfries-Squat-Inspector.gif',
    '/assets/Exerfries-Squat-Inspector-still.gif',
    '/assets/DMSansLatin.woff2',
    '/assets/InterLatin.woff2',
    '/assets/InterVariable.woff2',
    '/assets/ManropeLatin.woff2',
    '/assets/activity.css',
    '/assets/alert-dice.png',
    '/assets/api.js',
    '/assets/camera-feed.css',
    '/assets/camera.css',
    '/assets/camera.js',
    '/assets/capture-core.mjs',
    '/assets/cloud-overlay.css',
    '/assets/cloud.css',
    '/assets/channel.css',
    '/assets/play.css',
    '/assets/cloud.js',
    '/assets/counter-idle.png',
    '/assets/counter-idle.webp',
    '/assets/counter-paired.png',
    '/assets/counter-paired.webp',
    '/assets/counter-pairing.png',
    '/assets/counter-pairing.webp',
    '/assets/counter-retry.png',
    '/assets/counter-retry.webp',
    '/assets/donations.js',
    '/assets/exerfries-logo.png',
    '/assets/exerfries-standby.png',
    '/assets/exerfries-wordmark.png',
    '/assets/exerfries.css',
    '/assets/home-cat-feeding.png',
    '/assets/home-cat-surprised.png',
    '/assets/home-cat.png',
    '/assets/home-fries.png',
    '/assets/home-sweat-cat.png',
    '/assets/home.css',
    '/assets/welcome.css',
    '/assets/welcome.js',
    '/assets/welcome-sky.webp',
    '/assets/welcome-coin.svg',
    '/assets/welcome-devil.webp',
    '/assets/welcome-still.webp',
    '/assets/arms.svg',
    '/assets/march.svg',
    '/assets/guest.css',
    '/assets/studio/assets.json',

    '/assets/home.js',
    '/assets/leaderboard.css',
    '/assets/legacyRewards.js',
    '/assets/legal.css',
    '/assets/lift-blink.png',
    '/assets/lift-cheer0.png',
    '/assets/lift-complete.webp',
    '/assets/lift-ready0.png',
    '/assets/lift-rep.webp',
    '/assets/live-control.css',
    '/assets/studio-controls.css',
    '/assets/liveEvents.mjs',
    '/assets/mascot.js',
    '/assets/pose.mjs',
    '/assets/radio-connect.webp',
    '/assets/radio-connected.png',
    '/assets/radio-idle.png',
    '/assets/radio-idle.webp',
    '/assets/radio-signal.png',
    '/assets/ranking-feeder-cat.png',
    '/assets/ranking-trophy-cat.png',
    '/assets/resourceProvider/cameraCapture.js',
    '/assets/resourceProvider/donations.js',
    '/assets/resourceProvider/homeDemo.js',
    '/assets/resourceProvider/rewardRules.js',
    '/assets/rewardDraft.mjs',
    '/assets/rewardMath.mjs',
    '/assets/rewardRules.css',
    '/assets/rewardRules.js',
    '/assets/setup-complete-cat.png',
    '/assets/viewer-core.mjs',
    '/assets/viewer-progress.mjs',
    '/assets/viewer.css',
    '/assets/viewer.js',
    '/assets/wrapped.css',
    '/assets/wrappedSky.js',
}

FINGERPRINTED = {
    '/assets/exerfries-logo-4193250a61.webp',
    '/assets/exerfries-wordmark-a97ee9513f.webp',
    '/assets/home-fries-e7885d94a6.webp',
    '/assets/home-sweat-cat-8044eeeabe.webp',
    '/assets/ranking-feeder-cat-2ea9c74325.webp',
    '/assets/ranking-trophy-cat-8942710dcd.webp',
    '/assets/setup-complete-cat-5cf2c3a595.webp',
}

MIME = {
    '.json': 'application/json',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.png': 'image/png',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp',
    '.webm': 'video/webm',
    '.mp3': 'audio/mpeg',
    '.woff2': 'font/woff2',
}


def serve_asset(handler, path, react_entry):
    """Handle a public asset, or return the same 404 for every unknown route."""
    immutable = False
    if path in CLOUD_ASSETS:
        asset = STATIC / path.removeprefix('/assets/')
    elif path in SHARED_UI:
        asset = STATIC.parent / SHARED_UI[path]
    elif path in FINGERPRINTED or path in MEDIA:
        asset = STATIC / Path(path).name
        immutable = path in FINGERPRINTED
    elif re.fullmatch(r'/assets/react/vision/vision_wasm(?:_nosimd)?_internal\.(?:js|wasm)', path):
        asset = react_entry().parent / 'vision' / Path(path).name
        if not asset.is_file():
            return handler.reply(404, {'error': 'Not found'})
        mime = 'application/wasm' if asset.suffix == '.wasm' else 'text/javascript'
        return asset_response(handler, asset, mime)
    elif path.startswith('/assets/react/') and (asset := react_asset(path, react_entry())):
        immutable = path.startswith('/assets/react/chunks/')
    else:
        return handler.reply(404, {'error': 'Not found'})
    compact = None
    if path in MEDIA or path == '/assets/Exerfries-Squat-Inspector.gif':
        compact = STATIC / 'compact' / asset.name
    return asset_response(handler, asset, MIME[asset.suffix], immutable=immutable, compact=compact)
