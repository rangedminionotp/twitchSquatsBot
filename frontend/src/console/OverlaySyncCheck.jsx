import {useState, useEffect} from 'react';
import {verifyOverlay} from './verifyOverlay.js';

export function SyncCheck({uid}) {
  const [result,setResult]=useState('');
  const [checking,setChecking]=useState(false);
  async function check() {
    setChecking(true);
    setResult('');
    const guard=new AbortController();
    const timer=setTimeout(()=>guard.abort(),8000);
    try {
      const message=await verifyOverlay(uid,guard.signal);
      setResult(message+' · '+new Date().toLocaleTimeString());
    } catch {
      setResult('Could not verify sync. Check your login and retry.');
    } finally {
      clearTimeout(timer);
      setChecking(false);
    }
  }
  return <div className="studio-line">
    <button className="btn btn-text" disabled={checking} onClick={check}>
      {checking?'Checking…':'Check overlay sync'}
    </button>
    <span className="hint" role="status">{result}</span>
  </div>;
}
