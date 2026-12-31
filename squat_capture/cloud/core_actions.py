"""Built-in cloud command routes and domain error mappings."""
from squat_capture.cloud.community import CommunityConflict, RepTooEarly
from squat_capture.cloud.rep_rules import ChallengeConflict, DailyLimitReached
from squat_capture.cloud.reward_rates import RewardConflict
from squat_capture.cloud.subscriptions import has_points, SCOPES, desired


def action_error(error):
    if isinstance(error, RewardConflict):
        return 409, {'error': str(error), 'code': 'rules_conflict'}
    if isinstance(error, DailyLimitReached):
        return 409, {'error': str(error), 'code': 'daily_rep_limit'}
    if isinstance(error, RepTooEarly):
        return 409, {'error': str(error), 'code':'retry_progress'}
    if isinstance(error, (ChallengeConflict, CommunityConflict)):
        return 409, {'error': str(error)}
    return None


def register_core_actions(actions, settings, store, challenges, rewards, community):
    ok = actions.command

    def finish_onboarding(uid):
        store.finish_onboarding(uid)
        return {'onboarding_pending': False}

    def listener(session, payload, _token):
        uid = session['user_id']
        if payload['enabled'] is True:
            if not settings.events_for(uid):
                return 409, {'error': 'Live events are not enabled for this account'}, False
            kinds = desired(store.rules(uid), has_points(store, uid))
            if not kinds:
                return 409, {'error': 'Save at least one trigger in Reward rules first.'}, False
            _, credentials = store.credential_snapshot(uid)
            if not {SCOPES[k] for k in kinds}.issubset(credentials.get('scopes') or []):
                return 403, {'code': 'authorize', 'error': 'Authorize Twitch before enabling listening.'}, False
        store.enable_listener(uid, payload['enabled'])
        return 200, {'listener': store.listener(uid)}, False

    def logout(_session, _payload, token):
        store.logout(token)
        return 200, {'ok': True}, True

    def delete_account(session, _payload, _token):
        try:
            store.delete_account(session['user_id'])
        except ValueError as error:
            return 409, {'error': str(error)}, False
        return 200, {'ok': True}, True

    def delete_viewer(session, _payload, _token):
        if session['role'] != 'viewer':
            return 403, {'error': 'Viewer session required'}, False
        store.delete_viewer_data(session['user_id'], settings.community_owner_id)
        return 200, {'ok': True}, True

    def viewer_run(operation):
        def handle(uid, **fields):
            return {'run': operation(uid, **fields), 'community': community.viewer(uid)}
        return handle

    def confirmed(payload):
        return payload == {'confirm': 'DELETE'}

    ok('/api/owed', lambda uid, owed: {'user': store.set_owed(uid, owed)}, fields=('owed',))
    ok('/api/daily-reps', lambda uid, limit, timezone: {'daily_reps': challenges.daily.save(uid, limit, timezone)},
       fields=('limit', 'timezone'))
    ok('/api/onboarding/finish', finish_onboarding)
    actions.add('/api/rules', lambda session, payload, _token: (
        200, rewards.save_rules(session['user_id'], payload), False
    ), accepts=lambda _payload: True, max_body=16384)
    ok('/api/reward-rates', rewards.save_rates, fields=('amounts', 'rules_revision'))
    ok('/api/challenge/start', lambda uid, request_id: {'challenge': challenges.start(uid, request_id)},
       fields=('request_id',))
    ok('/api/capture/free', lambda uid, request_id, target, auto_continue=False: {
        'challenge': challenges.start(uid, request_id, target, auto_continue)},
       accepts=lambda payload: payload.keys() in ({'request_id', 'target'}, {'request_id', 'target', 'auto_continue'}))
    ok('/api/capture/auto-continue', lambda uid, run_id, enabled: {
        'challenge': challenges.set_auto_continue(uid, run_id, enabled)}, fields=('run_id','enabled'))
    ok('/api/capture/end', lambda uid, run_id: {'challenge': challenges.end_free(uid, run_id)}, fields=('run_id',))
    ok('/api/capture/target', lambda uid, run_id, target: {'challenge': challenges.set_target(uid, run_id, target)},
       fields=('run_id', 'target'))
    ok('/api/donations', rewards.configure,
       accepts=lambda payload: payload.keys() == {'source', 'settings', 'rules_revision'} and isinstance(payload['settings'], dict))
    ok('/api/challenge/pause', lambda uid, run_id: {'challenge': challenges.pause(uid, run_id)}, fields=('run_id',))
    ok('/api/capture/begin', challenges.begin_capture,
       fields=('request_id', 'page_id', 'run_id', 'target', 'auto_continue', 'queue_seq'))
    ok('/api/capture/claim', challenges.claim, fields=('run_id', 'page_id'))
    ok('/api/capture/progress', challenges.progress, fields=('run_id', 'lease', 'count'))
    actions.add('/api/listener', listener, fields=('enabled',))
    ok('/api/overlay/rotate', lambda uid: {'url': settings.origin + '/overlay/' + store.rotate_overlay(uid)})
    ok('/api/overlay/animation', lambda uid, animation: {'animation': store.save_overlay_animation(uid, animation)},
       fields=('animation',))
    actions.add('/api/logout', logout, allow_viewer=True)
    actions.add('/api/account/delete', delete_account, accepts=confirmed)
    ok('/api/community/revoke', community.revoke, fields=('contribution_id',))
    ok('/api/viewer/start', viewer_run(community.start), allow_viewer=True)
    ok('/api/viewer/calibrate', viewer_run(community.calibrate),
       fields=('run_id', 'standing_angle', 'squat_angle', 'duration_ms'), allow_viewer=True)
    def progress(session, payload, _token):
        uid = session['user_id']
        run = community.progress(uid, **payload, reward=session['role']=='viewer')
        return 200, {'run':run, 'community':community.viewer(uid)}, False

    progress_fields = {'run_id', 'sequence', 'count', 'elapsed_ms'}
    actions.add('/api/viewer/progress', progress, allow_viewer=True,
                accepts=lambda body: body.keys() == progress_fields or
                (community.play is not None and body.keys() == progress_fields | {'invite_id'}))
    actions.add('/api/viewer/delete', delete_viewer, accepts=confirmed, allow_viewer=True)
