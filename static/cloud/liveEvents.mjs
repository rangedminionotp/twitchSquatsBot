// A saved preference and a confirmed Twitch subscription are separate states.
export const permissions = {
  permissionSubscriptions: 'channel:read:subscriptions',
  permissionBits: 'bits:read',
  permissionPoints: 'channel:read:redemptions',
};

const notices = {
  stopping: ['Stopping', 'Incoming events are blocked while Twitch disconnects.'],
  sync_pending: ['Connecting', 'Waiting for Twitch to confirm your events.'],
  pending_or_attention: ['Connecting', 'If Twitch doesn’t connect, stop listening and try again.'],
  missing_permission: ['Needs access', 'Authorize Twitch to receive events for your reward rules.'],
  subscription_revoked: ['Needs access', 'Twitch revoked access. Review your permissions below.'],
  subscription_conflict: ['Needs attention', 'A subscription conflict needs a site administrator’s help.'],
  rate_limited: ['Retrying', 'Twitch is limiting requests. We’ll retry shortly.'],
  service_unavailable: ['Retrying', 'Twitch is temporarily unavailable. We’ll retry shortly.'],
  authorization_unavailable: ['Checking', 'Waiting for Twitch to verify your account.'],
};

export function liveEventsView(data) {
  const {events_available: available, event_listener: listener, authorization} = data;
  const enabled = Boolean(listener.enabled);
  const reconnect = authorization.state === 'reconnect_required' || listener.message === 'reconnect_required';
  const scopes = reconnect ? null : data.event_permissions;
  const required = data.required_event_permissions || [];
  const missing = !scopes?.length || required.some(scope => !scopes.includes(scope));
  const count = scopes ? Object.values(permissions).filter(scope => scopes.includes(scope)).length : null;
  const needsAuthorization = reconnect || (enabled && ['missing_permission','subscription_revoked'].includes(listener.message));
  const view = (label, help, tone = 'attention', action = null) => ({
    label, help, tone, scopes, count, enabled,
    action: enabled ? 'stop' : action,
    authorize: available && (count !== Object.keys(permissions).length || needsAuthorization),
  });
  if (!available) return view('Unavailable', 'Live events are disabled on this server.');
  if (reconnect) return view('Needs access', 'Reconnect Twitch to verify your permissions.');
  if (authorization.state !== 'connected') return view(...notices.authorization_unavailable);
  if (enabled && notices[listener.message]) return view(...notices[listener.message]);
  if (!enabled && listener.message === 'stopping') return view(...notices.stopping);
  if (!required.length || (enabled && listener.message === 'no_rules')) {
    return view('No rules', 'Set up at least one reward rule to receive events.', 'attention', 'rules');
  }
  if (missing) return view('Needs access', 'Grant access below for the events your reward rules use.');
  if (!enabled) return view('Off', 'Start listening to receive events from Twitch.', 'idle', 'start');
  if (listener.message === 'listening') return view('Listening', 'Viewer actions can now trigger squat rewards.', 'active');
  return view('Checking', 'Waiting for Twitch to confirm your events.');
}
