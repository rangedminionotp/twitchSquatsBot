export function cloudConsoleData(snapshot) {
  const {user, challenge, queue, stream} = snapshot;
  const active = challenge?.status === 'active';
  const current = challenge || (queue[0] && {...queue[0], id:queue[0].seq});
  const upcoming = (current?.mode === 'free' ? queue : queue.slice(1))
    .map(item => ({...item, id:item.seq, title:'Channel Points'}));
  return {
    current, upcoming, active, connected:true, username:user.login, avatar:user.avatar_url, canDisconnect:true,
    mode:active ? (challenge.camera_connected ? 'Tracking' : 'Waiting for camera') : challenge ? 'Paused' : 'Ready',
    cameraStatus:{label:challenge?.camera_connected ? 'Camera connected' : 'Camera Studio',
      detail:'Start the camera, then select Capture challenge to count.'},
    stats:{owed_squats:user.owed, stream_status:stream.state, completed_squats:stream.completed,
      last_stream_completed:stream.state === 'offline' ? stream.completed : null},
  };
}

export function cloudQueueAction(challenge, {action, target}, requestId) {
  switch (action) {
    case 'start': return challenge?.mode === 'free'
      ? ['/api/capture/free', {request_id:requestId, target:challenge.target}]
      : ['/api/challenge/start', {request_id:requestId}];
    case 'pause': return ['/api/challenge/pause', {run_id:challenge.id}];
    case 'end': return ['/api/capture/end', {run_id:challenge.id}];
    case 'add': return ['/api/capture/free', {request_id:requestId, target}];
    default: throw new Error('Unsupported cloud command');
  }
}
