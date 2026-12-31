"""Small authenticated transport surface. Server sessions supply every actor and tenant."""
from urllib.parse import parse_qs
from squat_capture.cloud.community import CommunityConflict


def register_play(actions, play):
    def command(session, payload, _token):
        try:
            return 200, play.command(session, **payload), False
        except PermissionError:
            return 403, {'error':'Your account cannot perform this Play action.'}, False
    required = {'request_id','action','subject','round_id'}
    actions.add('/api/community/play', command, allow_viewer=True,
                accepts=lambda p: required <= p.keys() <= required | {'expected_price'})


def read_play(handler, session, play, parsed):
    if not play:
        return handler.reply(404)
    if not session:
        return handler.reply(401, {'error':'Login required'})
    try:
        cursor = int(parse_qs(parsed.query).get('before',['0'])[0])
        data = play.read(session, cursor)
        return handler.reply(200, dict(data, csrf=session['csrf']), snapshot=True)
    except PermissionError:
        return handler.reply(403, {'error':'This account does not participate in this channel.'})
    except ValueError:
        return handler.reply(400, {'error':'Invalid wallet cursor.'})
    except CommunityConflict as exc:
        return handler.reply(409, {'error':str(exc)})
