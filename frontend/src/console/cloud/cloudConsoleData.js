export function cloudConsoleData(snapshot) {
  const {user, challenge, queue, stream} = snapshot;
  const active = challenge?.status === 'active';
  const streamerSets = snapshot.can_edit_set_target && snapshot.rules?.trigger_mode !== 'legacy';
  const current = challenge || (!streamerSets && queue[0] ? {...queue[0], id:queue[0].seq} : null);
  const upcoming = (streamerSets ? [] : current?.mode === 'free' ? queue : queue.slice(1))
    .map(item => ({...item, id:item.seq, title:'Channel Points'}));
  return {
    current, upcoming, active, connected:true, username:user.login, avatar:user.avatar_url, canDisconnect:true,
    liftProgress:{reps:user.lifetime, completed:user.last_completed_set},
    canEditSetTarget:snapshot.can_edit_set_target,
    setGoal:snapshot.challenge_templates?.squats?.goal,
    streamerSets,
    mode:active ? (challenge.camera_connected ? 'Tracking' : 'Waiting for camera') : challenge ? 'Paused' : 'Ready',
    // A saved URL alone doesn't mean Camera Studio is publishing.
    cameraFeedUrl:snapshot.camera_publishing === false ? null : snapshot.camera_feed_url,
    desktop:snapshot.desktop,
    stats:{owed_squats:user.owed, stream_status:stream.state, completed_squats:stream.completed,
      daily_reps:snapshot.daily_reps,
      last_stream_completed:stream.state === 'offline' && stream.started ? stream.completed : null},
  };
}

export function cloudQueueAction(challenge, {action, target, autoContinue}, requestId) {
  switch (action) {
    case 'start': return challenge?.mode === 'free'
      ? ['/api/capture/free', {request_id:requestId, target:challenge.target}]
      : ['/api/challenge/start', {request_id:requestId}];
    case 'pause': return ['/api/challenge/pause', {run_id:challenge.id}];
    case 'auto': return ['/api/capture/auto-continue', {run_id:challenge.id, enabled:autoContinue}];
    case 'end': return ['/api/capture/end', {run_id:challenge.id}];
    case 'target': return ['/api/capture/target', {run_id:challenge.id, target}];
    case 'add': return ['/api/capture/free', {request_id:requestId, target, ...(autoContinue && {auto_continue:true})}];
    default: throw new Error('Unsupported cloud command');
  }
}
export function dailyTimeZoneLabel(timeZone) {
  return (timeZone || 'UTC').split('/').at(-1).replaceAll('_', ' ');
}
