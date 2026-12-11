export function broadcastData(snapshot, completion = null) {
  const mode = completion ? 'complete' : snapshot.mode || (snapshot.current_set ? 'counting' : 'standby');
  const current = completion || snapshot.current_set;
  const segments = current ? Math.max(1, Math.min(20, current.target)) : 1;
  const progress = current?.target > 0 ? Math.min(1, Math.max(0, current.done / current.target)) : 0;
  const fill = Array.from({length:segments}, (_, index) => Math.max(0, Math.min(1, progress * segments - index)) * 100);
  const live = snapshot.stream_status === 'live';
  const last = !live && snapshot.stream_id
    ? snapshot.completed_squats ?? snapshot.last_stream_completed
    : snapshot.last_stream_completed;
  return {mode, current, fill, owed:snapshot.owed_squats, completed:live ? snapshot.completed_squats : null,
    last, added:snapshot.session_added ?? 0, live,
    supporters:snapshot.supporters || []};
}

export function newSupport(previous, current) {
  if (!previous || previous.stream_id !== current.stream_id || current.support_count <= previous.support_count) return null;
  return current.latest_support || null;
}

export function hasNewRep(previous, current) {
  const before = previous?.current_set;
  const after = current.current_set;
  return current.mode === 'counting' && !!before && !!after &&
    before.id === after.id && after.done > before.done;
}

export function showSupporters(mode, active, alert) {
  return mode === 'always' || (mode === 'auto' && (active || !!alert));
}
