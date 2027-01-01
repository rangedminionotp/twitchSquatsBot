export function localOverlayData(state = {}, refresh = false) {
  const count = Number(state.squat_count) || 0;
  const target = Number(state.squat_target) || 0;
  const percent = target > 0 ? Math.min(100, Math.round(count / target * 100)) : 0;
  const viewer = state.user_name || state.user_login || 'No active viewer';
  const reward = state.reward_title || 'squat redeem';
  let display;
  switch (state.status) {
    case 'active': display = {status:'active', pill:state.locked ? 'Locked' : 'Active', message:refresh ? `${viewer} redeemed ${reward}.` : reward, footer:'In Progress'}; break;
    case 'complete': display = {status:'complete', pill:'Unlocked', message:refresh ? `${viewer}’s challenge is complete.` : 'Challenge complete. Nicely done!', footer:'Complete'}; break;
    case 'skipped': display = {status:'skipped', pill:'Skipped', message:state.message || 'Redeem skipped.', footer:'Skipped'}; break;
    default: display = {status:'idle', pill:refresh ? 'Waiting' : 'Standby', message:refresh ? 'Waiting for a channel point redeem...' : '', footer:refresh ? 'Idle' : 'Ready'};
  }
  return {...display, count, target, percent, viewer: !refresh && display.status === 'idle' ? 'Your next rep starts here' : viewer,
    owed:Number(state.owed_squats || 0).toLocaleString('en-US'), completed:Number(state.completed_squats || 0).toLocaleString('en-US'),
    session:state.stream_status === 'live' ? 'this stream' : state.stream_status === 'offline' ? 'last stream · offline' : 'session · Twitch unavailable'};
}

export function cloudOverlayData(data) {
  if (!data) return {owed:'—', lifetime:'—', completed:'—', stream:'Checking…'};
  const stream = data.stream || {};
  const labels = {live:'Live', offline:'Offline · last stream retained', checking:'Checking Twitch stream', unavailable:'Twitch unavailable · lifetime still counts'};
  const live = stream.state === 'live';
  return {owed:data.owed, lifetime:data.lifetime, live,
    completedPeriods:data.completed_periods,
    added:stream.added, removed:stream.removed,
    completed:live ? stream.completed : stream.last_completed ?? '—',
    stream:stream.last_completed != null && !live ? 'Last stream' : labels[stream.state] || 'Checking'};
}
