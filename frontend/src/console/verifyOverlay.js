import {request} from '../../../static/cloud/api.js';

// Run only on request. Check the persisted Browser Source, never a local preview.
function snapshot(path, signal) {
  return request(path, undefined, undefined, {signal,redirect:'error'});
}

export function differences(account, overlay) {
  const problems = [];
  if (account.user.owed !== overlay.owed) problems.push('owed');
  if (account.user.lifetime !== overlay.lifetime) problems.push('lifetime');
  if (account.daily_reps.completed !== overlay.completed_periods?.today) problems.push('today');
  if (['status','done','target'].some(key=>account.challenge?.[key] !== overlay.challenge?.[key]))
    problems.push('current set');
  const theme = overlay.theme ?? {palette:'classic',font:'system',mascot:true,leaders:true,compact:false};
  if (Object.entries(account.studio.theme).some(([key,value])=>value!==theme[key])) problems.push('saved theme');
  if ((account.overlay_animation ?? 'both') !== (overlay.animation ?? 'both')) problems.push('viewer reactions');
  return problems;
}

export async function verifyOverlay(uid, signal) {
  // Retry a possible race between the two snapshots if someone is counting.
  for (let attempt=0; attempt<2; attempt++) {
    const account = await snapshot('/api/me',signal);
    if (account.user?.id !== uid) throw Error('Account changed');
    if (!account.overlay_link?.url) return 'No saved overlay link available.';
    const url = new URL(account.overlay_link.url,location.origin);
    if (url.origin !== location.origin || !/^\/overlay\/[\w-]+$/.test(url.pathname)) throw Error('Invalid link');
    const overlay = await snapshot('/api'+url.pathname,signal);
    const mismatches = differences(account,overlay);
    if (!mismatches.length)
      return 'Live control and overlay match · '+overlay.owed+' owed · '+overlay.completed_periods.today+' today';
    if (attempt) return 'Check again · Different values for '+mismatches.join(', ');
  }
}
