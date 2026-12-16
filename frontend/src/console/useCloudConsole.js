import {useCallback, useEffect, useRef, useState} from 'react';

async function request(path, payload, csrf) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(path, {cache:'no-store', signal:controller.signal, ...(payload !== undefined && {
      method:'POST', headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},
      body:JSON.stringify(payload),
    })});
    const data = await response.json();
    if (!response.ok) throw Object.assign(new Error(data.error || 'Request failed'), {status:response.status});
    return data;
  } finally {
    clearTimeout(timer);
  }
}

export function useCloudConsole(includeOverlay = false) {
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const revision = useRef(0);
  const identity = useRef(null);

  async function refresh() {
    const version = ++revision.current;
    try {
      const next = await request(includeOverlay ? '/api/me?overlay=1' : '/api/me');
      if (version !== revision.current) return;
      if (identity.current && identity.current !== next.user.id) { location.reload(); return; }
      identity.current = next.user.id;
      setSnapshot(next);
    } catch (failure) {
      if (version !== revision.current) return;
      if (failure.status === 401 || failure.status === 403) setSnapshot(null);
      setError(failure.message);
    }
  }

  useEffect(() => {
    void refresh();
    const interval = setInterval(() => { if (!pending.current) void refresh(); }, 2500);
    return () => { clearInterval(interval); revision.current++; };
  }, [includeOverlay]);

  async function mutate(path, payload) {
    if (pending.current || !snapshot) return;
    pending.current = true;
    revision.current++;
    setBusy(true);
    setError('');
    try {
      const data = await request(path, payload, snapshot.csrf);
      if (path === '/api/logout') location.assign('/');
      else await refresh();
      return data;
    } catch (failure) {
      if (failure.status === 401 || failure.status === 403) await refresh();
      setError(failure.message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  // Reading a report shouldn't lock live controls or trigger another console refresh.
  const csrf = snapshot?.csrf;
  const loadHistory = useCallback(year => request('/api/studio/history', {year}, csrf), [csrf]);
  const loadActivity = useCallback(filters => request('/api/studio/activity', filters, csrf), [csrf]);
  const loadLeaderboard = useCallback(filters => request('/api/studio/leaderboard', filters, csrf), [csrf]);
  const shareLeaderboard = useCallback(action => request('/api/studio/leaderboard/share', {action}, csrf), [csrf]);
  return {snapshot, error, busy, mutate, refresh, loadHistory, loadActivity, loadLeaderboard, shareLeaderboard, loadRewards: () => request('/api/rewards')};
}
