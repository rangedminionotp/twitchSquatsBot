import {useCallback, useEffect, useRef, useState} from 'react';
import {request, isTransientFailure} from '../../../static/cloud/api.js';
import {consoleFeed} from './consoleFeed.js';
import labels from '../../../static/cloud/resourceProvider/rewardRules.js';

export function useCloudConsole(includeOverlay = false, settings) {
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const revision = useRef(0);
  const identity = useRef(null);
  const lastRead = useRef({});
  const maintenance = useRef(null);

  useEffect(()=>{
    const check = event=>{ if (event.persisted) location.reload(); };
    window.addEventListener('pageshow',check);
    return ()=>window.removeEventListener('pageshow',check);
  },[]);

  async function refresh() {
    if (settings) return settings.refresh();
    const version = ++revision.current;
    try {
      const slot = {...lastRead.current};
      const next = await request(includeOverlay ? '/api/me?console=1&overlay=1' : '/api/me?console=1', null, null, {snapshot:slot});
      if (version !== revision.current) return;
      if (identity.current && identity.current !== next.user.id) { location.reload(); return; }
      identity.current = next.user.id;
      lastRead.current = slot;
      // A 304 still confirms the current account and resets the sync indicator.
      setSnapshot({...next});
      setError(current => current === maintenance.current ? '' : current);
    } catch (failure) {
      if (version !== revision.current) return;
      if (failure.status === 401 || failure.status === 403) {
        lastRead.current = {};
        setSnapshot(null);
      }
      setError(failure.message);
      if (failure.code === 'bandwidth') {
        maintenance.current = failure.message;
        return failure.retryMs;
      }
    }
  }

  useEffect(() => {
    if (settings) return settings.subscribe(setSnapshot);
    const stop = consoleFeed({
      url:includeOverlay ? '/api/me/events?overlay=1' : '/api/me/events',
      refresh, tag:() => lastRead.current.tag, busy:() => pending.current,
      heartbeat:() => setSnapshot(current => current && {...current}),
    });
    return () => {
      stop();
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
  const loadActivity = useCallback((filters,signal) => request('/api/studio/activity', filters, csrf, {signal}), [csrf]);
  const loadLeaderboard = useCallback((filters,signal) => request('/api/studio/leaderboard', filters, csrf, {signal}), [csrf]);
  const shareLeaderboard = useCallback(action => request('/api/studio/leaderboard/share', {action}, csrf), [csrf]);
  return {snapshot, error, busy, mutate, refresh, loadHistory, loadRecap, loadActivity, loadLeaderboard, shareLeaderboard, loadRewards: () => request('/api/rewards')};
}
