import {useEffect, useRef, useState} from 'react';

// React to new reps only, never to the first snapshot or a theme change.
export function useLiftEvent(state,enabled,customSets) {
  const previous = useRef(null);
  const [lift,setLift] = useState(null);
  const lifetime = state?.lifetime;
  const set = state?.challenge;
  useEffect(()=>{
    const last = previous.current;
    previous.current = {lifetime,set};
    if (!enabled) { setLift(null); return; }
    if (last?.lifetime==null || !(lifetime>last.lifetime)) return;
    const completed = last.set && last.set.done + lifetime - last.lifetime >= last.set.target;
    if (completed && customSets) { setLift(null); return; }
    setLift({id:'lift-'+lifetime,animation:completed?'complete':'rep'});
  },[lifetime,enabled,customSets,set?.done,set?.target]);
  useEffect(()=>{
    if (!lift) return;
    const timer = setTimeout(()=>setLift(null),1000);
    return ()=>clearTimeout(timer);
  },[lift]);
  return enabled ? lift : null;
}
