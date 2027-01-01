import {useCallback, useLayoutEffect, useRef, useState} from 'react';
import {createPlayer, signalInbox, input, legacyAllowed} from '../../shared/overlay/playback.js';
import {setInbox} from '../../shared/overlay/setFX.js';
import {giftTiersEnabled, subscriptionInbox, updateAlertQueue} from '../../shared/overlay/daydream.js';

export function useDaydream(state, picks, preview, gifts, sets, theme) {
  const [play]=useState(createPlayer);
  const [receiveSignals]=useState(signalInbox);
  const doc=theme.template;
  const [receiveSets] = useState(setInbox);
  const [receive] = useState(subscriptionInbox);
  const seasonal = useRef(new Set());
  const [queue,setQueue] = useState([]);
  // Stabilize the selection across SSE snapshots containing equivalent new arrays.
  const selection = picks.join(',');
  const giftSelection = gifts.join(',');
  const setSelection = sets.join(',');
  const tiers = giftTiersEnabled(theme,gifts);
  useLayoutEffect(()=>{
    const subs = selection ? selection.split(',') : [];
    const gifts = giftSelection ? giftSelection.split(',') : [];
    const celebrations = setSelection ? setSelection.split(',') : [];
    const route=item=>{
      const signal=input(item);
      return legacyAllowed(doc,signal.type) ? undefined : play(doc,signal);
    };
    const fresh = receive(state?.subscriptions,true,preview,subs,gifts,tiers,doc && route);
    fresh.push(...receiveSets(state,celebrations,preview,doc && route),...receiveSignals(state,doc,play));
    const special = state?.seasonal;
    if (special?.kind==='seasonal' && special.id && !seasonal.current.has(special.id)) {
      seasonal.current.add(special.id);
      fresh.push({...special,expires:performance.now()+special.remaining_ms});
    }
    setQueue(items=>updateAlertQueue(items,fresh,subs,preview,gifts,celebrations,tiers));
  },[receive, receiveSets, state, selection, giftSelection, setSelection, preview, tiers,doc,play,receiveSignals]);
  const current = queue[0];
  const finish = useCallback(()=>{
    setQueue(items=>items[0] === current ? items.slice(1) : items);
  },[current]);
  return [current,finish];
}
