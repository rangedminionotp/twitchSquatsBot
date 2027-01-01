import {useEffect, useRef, useState} from 'react';

// Batch bursts without restarting the timer on each new event. Idle heartbeats
// carry the same revision and never schedule a report read.
export function useReportRevision(value) {
  const latest = useRef(value);
  const [revision,setRevision] = useState(value);
  useEffect(()=>{ latest.current = value; },[value]);
  const changed = revision !== value;
  useEffect(()=>{
    if (!changed) return;
    const timer = setTimeout(()=>setRevision(latest.current),400);
    return ()=>clearTimeout(timer);
  },[changed]);
  return revision;
}
