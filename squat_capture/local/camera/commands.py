"""Local queue and camera commands, independent of HTTP request handling."""
import uuid


def queue_action(payload, counters, camera, overlay, check_game):
    if not isinstance(payload, dict):
        raise ValueError('Expected a queue action object')
    action = payload.get('action')
    if action == 'add':
        target = payload.get('target')
        if type(target) is not int or not 1 <= target <= 100:
            raise ValueError('Enter a set of 1–100 squats')
        queue = counters.enqueue('manual:' + uuid.uuid4().hex, 'Streamer', 'Manual set', target, manual=True)
    elif action == 'rep':
        stats = counters.adjust_current_rep(payload.get('item_id'), payload.get('delta'))
        overlay.publish(stats)
        queue = counters.queue_snapshot()
    elif action == 'start':
        if not camera.snapshot().get('telemetry', {}).get('camera_live'):
            if payload.get('manual') is not True:
                raise ValueError('Open Camera Overlay and start the camera first')
        allowed, reason = check_game()
        if not allowed:
            raise ValueError('League check: ' + reason)
        queue = counters.set_queue_active(True)
        camera.update({'mode': 'capture'})
    elif action == 'pause':
        queue = counters.set_queue_active(False)
        camera.update({'mode': 'webcam'})
    else:
        raise ValueError('Unknown queue action')
    return queue


def camera_progress(payload, counters, camera, overlay):
    if not camera.owns(payload.get('page_id')):
        raise ValueError('Camera ownership expired; reconnect before syncing')
    count = payload.get("count")
    session = payload.get("capture_session_id")
    if not isinstance(count, int) or isinstance(count, bool) or count < 0 or count > 1000000 or not isinstance(session, str) or not 1 <= len(session) <= 100:
        raise ValueError("Invalid camera progress")
    stats = counters.record_count("camera:" + session, count, payload.get('queue_run'))
    overlay.publish(stats)
    return stats
