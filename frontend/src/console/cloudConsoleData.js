export function cloudConsoleData(snapshot) {
  const {user, challenge, queue, stream} = snapshot;
  const active = challenge?.status === 'active';
  const streamerSets = snapshot.can_edit_set_target && snapshot.rules?.trigger_mode !== 'legacy';
  const current = challenge || (!streamerSets && queue[0] ? {...queue[0], id:queue[0].seq} : null);
  const upcoming = (streamerSets ? [] : current?.mode === 'free' ? queue : queue.slice(1))
    .map(item => ({...item, id:item.seq, title:'Channel Points'}));
  return {
    current, upcoming, active, connected:true, username:user.login, avatar:user.avatar_url, canDisconnect:true,
    canEditSetTarget:snapshot.can_edit_set_target,
    streamerSets,
    mode:active ? (challenge.camera_connected ? 'Tracking' : 'Waiting for camera') : challenge ? 'Paused' : 'Ready',
    cameraStatus:{label:challenge?.camera_connected ? 'Camera connected' : 'Camera Studio',
      detail:'Start the camera, then select Capture challenge to count.'},
    stats:{owed_squats:user.owed, stream_status:stream.state, completed_squats:stream.completed,
      daily_reps:snapshot.daily_reps,
      last_stream_completed:stream.state === 'offline' && stream.started ? stream.completed : null},
  };
}

export function cloudQueueAction(challenge, {action, target}, requestId) {
  switch (action) {
    case 'start': return challenge?.mode === 'free'
      ? ['/api/capture/free', {request_id:requestId, target:challenge.target}]
      : ['/api/challenge/start', {request_id:requestId}];
    case 'pause': return ['/api/challenge/pause', {run_id:challenge.id}];
    case 'end': return ['/api/capture/end', {run_id:challenge.id}];
    case 'target': return ['/api/capture/target', {run_id:challenge.id, target}];
    case 'add': return ['/api/capture/free', {request_id:requestId, target}];
    default: throw new Error('Unsupported cloud command');
  }
}
export function channelRewardRules(rules = {}, donations = {}) {
  const entries = [];
  if (rules.trigger_mode !== 'points') {
    if (rules.sub_reps > 0) entries.push({id:'sub', kind:'sub', reps:rules.sub_reps});
    if (rules.gift_reps > 0) entries.push({id:'gift', kind:'gift', reps:rules.gift_reps});
    if (rules.bits_reps > 0) entries.push({id:'bits', kind:'bits', unit:rules.bits_unit, reps:rules.bits_reps});
    if (rules.bits_reps > 0 && rules.bits_bundle_reps > 0) entries.push({id:'bits-bundle', kind:'bits', unit:rules.bits_bundle_unit, reps:rules.bits_bundle_reps});
    for (const [provider, settings] of Object.entries(donations)) {
      if (settings.enabled && settings.squats > 0) entries.push({id:provider, kind:'donation', unit:settings.unit, currency:settings.currency, reps:settings.squats});
    }
  }
  if (rules.trigger_mode !== 'paid' && rules.reward_id && rules.reward_reps > 0) {
    entries.push({id:'points', kind:rules.trigger_mode === 'legacy' ? 'pointsQueue' : 'points', reps:rules.reward_reps});
  }
  if (rules.fries_reward_id && rules.fries_reps > 0) entries.push({id:'fries', kind:'fries', reps:-rules.fries_reps});
  return entries;
}

export function dailyTimeZoneLabel(timeZone) {
  return (timeZone || 'UTC').split('/').at(-1).replaceAll('_', ' ');
}

export function groupRewardRules(rewards) {
  const kinds = [ ['sub', 'gift'], ['bits'], ['donation'], ['points', 'pointsQueue', 'fries'] ];
  return kinds.map(group => rewards.filter(rule => group.includes(rule.kind))).filter(group => group.length);
}
