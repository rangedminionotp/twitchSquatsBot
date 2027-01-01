import {editorTheme, sameDesign} from '../../shared/overlay/overlayDesign.js';

export function overlayPath(link, origin) {
  if (!link) return null;
  try {
    const url = new URL(link, origin);
    if (url.origin === origin && /^\/overlay\/[\w-]+$/.test(url.pathname)) return url.pathname;
  } catch { /* An unusable link must never start a request. */ }
  return null;
}

export function differences(account, overlay) {
  const problems = [];
  if (account.user.owed !== overlay.owed) problems.push('owed');
  if (account.user.lifetime !== overlay.lifetime) problems.push('lifetime');
  if (account.daily_reps.completed !== overlay.completed_periods?.today) problems.push('today');
  if (['status','done','target'].some(key=>account.challenge?.[key] !== overlay.challenge?.[key]))
    problems.push('current set');
  if (!sameDesign(editorTheme(account.studio.theme),editorTheme(overlay.theme))) problems.push('saved theme');
  if ((account.overlay_animation ?? 'both') !== (overlay.animation ?? 'both')) problems.push('viewer reactions');
  return problems;
}

// Compare the two existing feeds before applying any test events or local edits.
export function overlayStatus(account, source, {dirty, saving, stale, delayed} = {}) {
  if (!account.overlay_link?.url) return account.overlay_link?.legacy ? 'unverified' : 'unlinked';
  if (source.invalid) return 'invalid';
  if (source.error || stale) return 'reconnecting';
  if (!source.state) return 'checking';
  if (saving) return 'saving';
  if (differences(account,source.state).length) return delayed ? 'mismatch' : 'checking';
  return dirty ? 'draft' : 'synced';
}
