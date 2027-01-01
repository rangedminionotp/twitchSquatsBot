export const setupRows = {
  authorize: {label:'Twitch events', action:'Authorized'},
  rules: {label:'Viewer rewards', action:'Edit rules'},
  limit: {label:'Daily rep limit'},
  overlay: {label:'Squat overlay', action:'Preview'},
  listen: {label:'Live events'},
};
export const steps = Object.keys(setupRows);

export function listenerStatus(listener) {
  if (!listener.enabled) return 'Paused';
  if (listener.message === 'listening') return 'Listening';
  if (['sync_pending','pending_or_attention'].includes(listener.message)) return 'Connecting…';
  return 'Needs attention';
}

export function setupProgress(s) {
  const granted = s.event_permissions || [];
  const required = s.required_event_permissions || [];
  const {rules, event_listener: listener, daily_reps: daily, studio, overlay_link: link} = s;
  const authorized = s.events_available && s.authorization?.state === 'connected' &&
    granted.length > 0 && required.every(scope => granted.includes(scope));
  const hasRules = required.length > 0 && (rules.trigger_mode !== 'legacy' ||
    (rules.reward_enabled && rules.reward_id) || (rules.fries_enabled && rules.fries_reward_id));
  const hasLimit = daily?.limit > 0 || !!daily?.timezone; // Saving “No limit” also saves the time zone.
  const hasLink = !!(link?.url || link?.legacy);
  const confirmed = hasLink && (studio?.overlay_confirmed || (studio?.setup && studio.deferred == null));
  const listening = !!listener?.enabled && listener.message === 'listening';
  // Progress is sequential. An already-running listener cannot confirm a Browser Source.
  const index = [authorized, hasRules, hasLimit, confirmed, listening].findIndex(done => !done);
  const configured = index < 0 || (steps[index] === 'listen' && !!studio?.setup);
  return {step:steps[index], completed:index < 0 ? steps.length : index, complete:index < 0, configured, hasLink, listening};
}
