import {useCallback, useEffect, useRef, useState} from 'react';
import {request, isTransientFailure} from '../../../static/cloud/api.js';
import labels from '../../../static/cloud/resourceProvider/rewardRules.js';

export function useCloudConsole(includeOverlay = false, settings) {
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const revision = useRef(0);
  const identity = useRef(null);
  const lastRead = useRef({});

  async function refresh() {
    if (settings) return settings.refresh();
    const version = ++revision.current;
    try {
      const slot = {...lastRead.current};
      const next = await request(includeOverlay ? '/api/me?overlay=1' : '/api/me', null, null, {snapshot:slot});
      if (version !== revision.current) return;
      if (identity.current && identity.current !== next.user.id) { location.reload(); return; }
      identity.current = next.user.id;
      lastRead.current = slot;
      // A 304 still confirms the current account and resets the sync indicator.
      setSnapshot({...next});
    } catch (failure) {
      if (version !== revision.current) return;
      if (failure.status === 401 || failure.status === 403) {
        lastRead.current = {};
        setSnapshot(null);
      }
      setError(failure.message);
    }
  }

  useEffect(() => {
    if (settings) return settings.subscribe(setSnapshot);
    let reading = false;
    async function poll() {
      if (document.hidden || pending.current || reading) return;
      reading = true;
      try { await refresh(); }
      finally { reading = false; }
    }
    void poll();
    const interval = setInterval(poll, 2500);
    document.addEventListener('visibilitychange', poll);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', poll);
      revision.current++;
    };
  }, [includeOverlay, settings]);

  async function mutate(path, payload) {
    if (pending.current || !snapshot) return;
    pending.current = true;
    revision.current++;
    setBusy(true);
    setError('');
    try {
      const data = await request(path, payload, snapshot.csrf);
      if (path === '/api/logout') location.assign('/');
      else {
        if (data.rules_revision) setSnapshot(current => current && {...current,
          rules:data.rules, donations:data.donations, rules_revision:data.rules_revision});
        if (settings) void settings.afterChange();
        else await refresh();
      }
      return data;
    } catch (failure) {
      if (failure.status === 401 || failure.status === 403 || failure.code === 'rules_conflict') {
        if (settings) void settings.afterChange();
        else await refresh();
      }
      setError(path === '/api/rules' && isTransientFailure(failure) ? labels.saveUnconfirmed : failure.message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  // Reading a report shouldn't lock live controls or trigger another console refresh.
  const csrf = snapshot?.csrf;
  const loadHistory = useCallback(year => request('/api/studio/history', {year}, csrf), [csrf]);
  const loadRecap = useCallback(stream_id => request('/api/studio/recap', {stream_id}, csrf), [csrf]);
  const loadActivity = useCallback(filters => request('/api/studio/activity', filters, csrf), [csrf]);
  const loadLeaderboard = useCallback(filters => request('/api/studio/leaderboard', filters, csrf), [csrf]);
  const shareLeaderboard = useCallback(action => request('/api/studio/leaderboard/share', {action}, csrf), [csrf]);
  return {snapshot, error, busy, mutate, refresh, loadHistory, loadRecap, loadActivity, loadLeaderboard, shareLeaderboard, loadRewards: () => request('/api/rewards')};
}
