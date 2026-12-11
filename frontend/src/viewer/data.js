export const coach = {
  standing:['1','Stand tall and hold','Keep both shoulders and one full leg visible.'],
  squat:['2','Show your squat depth','Lower to a comfortable depth and hold briefly.'],
  return:['3','Return to standing','Stand tall once more to finish calibration.'],
  ready:['✓','Calibration complete','Your personal motion range is ready.'],
  idle:['0','Ready to begin','Start the camera, then follow the calibration prompts.'],
};

export function progressPayload(run, elapsedBase, started, now) {
  return {run_id:run.id, sequence:run.seq + 1, count:run.accepted + 1, elapsed_ms:Math.round(elapsedBase + now - started)};
}

export function viewerData(state) {
  const {community, run, result, mode} = state;
  const signedIn = !!state.user;
  const cameraOn = mode !== 'idle' && mode !== 'opening';
  return {...state, signedIn, cameraOn,
    total:community ? Number(community.community_total).toLocaleString() : '—',
    allowance:community?.daily_limit ? `${community.today ?? 0} / ${community.daily_limit}` : '— / 100',
    dailyPercent:community?.daily_limit ? Math.min(100, 100 * (community.today ?? 0) / community.daily_limit) : 0,
    cap:community?.remaining_today === 0,
    count:state.optimistic ?? run?.accepted ?? 0,
    target:run?.target ?? 20,
    coaching:coach[result?.stage] || coach.idle,
  };
}

export function drawPose(canvas, video, points) {
  const {videoWidth:width, videoHeight:height} = video;
  if (!width || !height) return;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, width, height);
  if (!points) return;
  const links = [[11,12],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28]];
  const visible = point => (point?.visibility ?? 0) >= .55;
  ctx.lineWidth = Math.max(3, width / 300);
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#63ead1cc';
  for (const [a,b] of links) {
    const p = points[a], q = points[b];
    if (!visible(p) || !visible(q)) continue;
    ctx.beginPath(); ctx.moveTo(p.x * width, p.y * height); ctx.lineTo(q.x * width, q.y * height); ctx.stroke();
  }
  ctx.fillStyle = '#d9fff8';
  for (const i of new Set(links.flat())) {
    const p = points[i];
    if (!visible(p)) continue;
    ctx.beginPath(); ctx.arc(p.x * width, p.y * height, Math.max(4, width / 220), 0, Math.PI * 2); ctx.fill();
  }
}
