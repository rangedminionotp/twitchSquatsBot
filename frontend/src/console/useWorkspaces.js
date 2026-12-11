import {useEffect, useState} from 'react';
import {request} from './useConsole.js';
import {activityData, rewardSettings, setupData} from './workspaceData.js';

export function useSetup() {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [revision, reload] = useState(0);
  useEffect(() => {
    const lifetime = new AbortController();
    let timer;
    async function load() {
      try {
        const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(10000)]);
        const [account, health] = await Promise.all([request('/api/settings', null, signal), request('/api/diagnostics', null, signal)]);
        if (!lifetime.signal.aborted) setData(setupData(account, health));
      } catch (failure) { if (!lifetime.signal.aborted) setMessage(failure.message); }
      finally { if (!lifetime.signal.aborted) timer = setTimeout(load, 10000); }
    }
    void load();
    return () => { lifetime.abort(); clearTimeout(timer); };
  }, [revision]);
  async function save(values) {
    setBusy(true);
    try { await request('/api/settings', values); setMessage('Setup progress saved.'); reload(n => n + 1); }
    catch (failure) { setMessage(failure.message); }
    finally { setBusy(false); }
  }
  return {data, busy, message, save};
}

export function useRewards() {
  const [rewards, setRewards] = useState([]);
  const [selection, setSelection] = useState('');
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const lifetime = new AbortController();
    const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(10000)]);
    async function load() {
      setBusy(true);
      setMessage('');
      try {
        const {settings, twitch} = await request('/api/settings', null, signal);
        if (signal.aborted) return;
        const ready = twitch.state === 'connected';
        setConnected(ready);
        if (!ready) { setMessage('Connect Twitch before configuring rewards.'); return; }
        const result = await request('/api/twitch/rewards', null, signal);
        setRewards(result.rewards);
        setSelection(settings.target_reward_id || '');
      } catch (error) { if (!lifetime.signal.aborted) setMessage(error.message); }
      finally { if (!lifetime.signal.aborted) setBusy(false); }
    }
    void load();
    return () => lifetime.abort();
  }, [reload]);
  async function save() {
    setBusy(true);
    try { await request('/api/settings', rewardSettings(rewards, selection)); setMessage('Reward saved.'); }
    catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  return {rewards, selection, setSelection, connected, busy, message, save, reload:() => setReload(n => n + 1)};
}

export function useActivity() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const lifetime = new AbortController();
    let timer;
    async function load() {
      try {
        const value = await request('/api/diagnostics', null, AbortSignal.any([lifetime.signal, AbortSignal.timeout(10000)]));
        if (!lifetime.signal.aborted) { setData(value); setError(''); }
      } catch (failure) { if (!lifetime.signal.aborted) setError(failure.message); }
      finally { if (!lifetime.signal.aborted) timer = setTimeout(load, 10000); }
    }
    void load();
    return () => { lifetime.abort(); clearTimeout(timer); };
  }, []);
  return {...activityData(data), loading:!data && !error, error};
}
