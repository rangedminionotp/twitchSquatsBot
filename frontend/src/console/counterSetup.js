function syncStatus({desktop, daily_reps, stream, challenge}) {
  if (!desktop.enabled) return 'paused';
  if (!daily_reps.limit) return 'limit';
  if (!daily_reps.remaining) return 'reached';
  if (stream?.state !== 'live') return 'waiting';
  if (challenge?.status === 'paused') return 'setPaused';
  if (desktop.ready && desktop.online) return 'live';
  return challenge?.camera_connected ? 'camera' : 'offline';
}

export function pairingState(paired, attempt) {
  if (paired) return {cat:'paired'};
  if (attempt.code) return {cat:'pairing', message:'waiting'};
  if (attempt.pending) return {cat:'pairing', message:'pairing'};
  if (attempt.error) return {cat:'retry', message:attempt.error};
  return {cat:'idle'};
}

export function counterSetup(snapshot, downloadRequested) {
  const {paired, online} = snapshot.desktop;
  if (!paired) return {step: downloadRequested ? 2 : 1, pc: 'missing', sync: null};
  return {
    step: snapshot.desktop.enabled ? null : 3,
    pc: online ? 'online' : 'paired',
    sync: syncStatus(snapshot),
  };
}
