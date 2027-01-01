import {useEffect, useState} from 'react';
import {request} from '../useConsole.js';

export function useSettings() {
  const [snapshot, setSnapshot] = useState(null);
  const [health, setHealth] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [login, setLogin] = useState(null);
  useEffect(() => {
    const lifetime = new AbortController();
    let timer;
    async function refresh() {
      const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(10000)]);
      const [account, diagnostics] = await Promise.allSettled([request('/api/settings', null, signal), request('/api/diagnostics', null, signal)]);
      if (lifetime.signal.aborted) return;
      if (account.status === 'fulfilled') setSnapshot(account.value);
      if (diagnostics.status === 'fulfilled') setHealth(diagnostics.value);
      if (account.status === 'rejected') setMessage(account.reason.message);
      timer = setTimeout(refresh, login ? 2000 : 10000);
    }
    void refresh();
    return () => { lifetime.abort(); clearTimeout(timer); };
  }, [login]);
  useEffect(() => {
    if (!login || !['success','failed'].includes(snapshot?.twitch?.auth_state)) return;
    setMessage(snapshot.twitch.auth_state === 'success' ? 'Twitch connected.' : snapshot.twitch.message);
    setLogin(null);
  }, [login, snapshot]);

  async function run(task) {
    setBusy(true);
    try { setMessage(await task()); }
    catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  return {snapshot, health, message, busy, login,
    connect:() => run(async () => {
      setLogin(await request('/api/twitch/login', {}));
      return 'Continue on Twitch using the code below.';
    }),
    save:values => run(async () => {
      const result = await request('/api/settings', values);
      setSnapshot(old => ({...old, settings:result.settings}));
      return 'Settings saved.';
    }),
    rule:values => run(async () => {
      const result = await request('/api/test-rule', values);
      return `TEST ONLY · +${result.delta} owed · ${result.reason}`;
    }),
    testLeague:() => run(async () => {
      const result = await request('/api/riot/test', {});
      return result.allowed ? 'All idle — redeems are allowed.' : `Blocked — ${result.reason}`;
    }),
  };
}
