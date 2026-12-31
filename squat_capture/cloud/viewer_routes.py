"""Read-only community and viewer resources. Writes retain their own role checks."""
from squat_capture.cloud.community import CommunityConflict
from squat_capture.cloud.token_hash import digest


def viewer_readers(store, community, viewer_links):
    def public(handler, _cookie):
        try:
            data = viewer_links(community.public())
            handler.reply(200, dict(data, has_catalog=True) if community.play else data)
        except CommunityConflict as error:
            handler.reply(503, {'error': str(error)})

    def catalog(handler, _cookie):
        if not community.play:
            return handler.reply(404)
        try:
            identity = community.public()
            handler.reply(200, dict(community.play.catalog(), channel=identity['channel']))
        except CommunityConflict as error:
            handler.reply(503, {'error': str(error)})

    def admin(handler, cookie):
        session = store.session(handler.cookie(cookie))
        if not session:
            return handler.reply(401, {'error': 'Login required'})
        if session['role'] != 'admin':
            return handler.reply(403, {'error': 'Broadcaster access required'})
        try:
            handler.reply(200, community.admin(session['user_id']))
        except CommunityConflict as error:
            handler.reply(403, {'error': str(error)})

    def viewer(handler, cookie):
        session = store.session(handler.cookie(cookie))
        if not session:
            return handler.reply(401, {'error': 'Login required'})
        try:
            uid = session['user_id']
            handler.reply(200, {
                'user': {'login': store.profile(uid)['login']},
                'csrf': session['csrf'],
                'role': session['role'],
                'owner': uid == community.owner_id,
                'has_catalog': bool(community.play),
                'progress_scope': digest(f'viewer:{community.owner_id}:{uid}'),
                'play': bool(community.play and community.play.participant(session)),
                'can_delete': session['role'] == 'viewer' and uid != community.owner_id,
                'community': viewer_links(community.viewer(uid)),
            })
        except CommunityConflict as error:
            handler.reply(503, {'error': str(error)})

    return {'/api/community/catalog': catalog, '/api/community': public, '/api/community/admin': admin, '/api/viewer': viewer}
