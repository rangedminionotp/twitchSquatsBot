"""Private console change notifications. Never send an account body on a stream."""
import time

from squat_capture.cloud.web.transport.transfer import json_bytes, send_event, start_events, validator


def console_snapshot(data):
    # These poll timestamps change without any visible change. Health/staleness
    # has already been calculated. Keep the server clock for recent recap retries.
    data['authorization'].pop('checked', None)
    listener = data['event_listener']
    listener.pop('checked', None)
    for subscription in listener['subscriptions']:
        subscription.pop('updated', None)
    stream = data['stream']
    if not (stream['state'] == 'offline' and stream['ended']
            and 0 <= stream['checked'] - stream['ended'] <= 900):
        stream.pop('checked', None)
    return data


def serve_console(request, store, session, token, read):
    if 'text/event-stream' not in request.headers.get('Accept', ''):
        return request.reply(406)
    with store.console_updates.subscribe(session['user_id']) as changed:
        if changed is None:
            return request.reply(503, headers=[('Retry-After', '30')])
        try:
            start_events(request)
            previous = None
            while True:
                changed.clear()
                if store.session(token) != session:
                    send_event(request, b'event: invalid\ndata: 1\n\n')
                    request.wfile.flush()
                    return
                # Register before reading, so a concurrent commit wakes the
                # next check. Coalesce bursts from rapid consecutive writes.
                tag = validator(json_bytes(read()))
                packet = b'.' if tag == previous else tag.encode('ascii')
                send_event(request, b'data: ' + packet + b'\n\n')
                request.wfile.flush()
                previous = tag
                if changed.wait(2.5):
                    time.sleep(0.1)
        except (ConnectionError, TimeoutError):
            pass
