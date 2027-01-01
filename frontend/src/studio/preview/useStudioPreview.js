import {useEffect, useState} from 'react';
import {daydreamMs, makeShuffle} from '../../shared/overlay/daydream.js';
import {createPlayer, simulation} from '../../shared/overlay/playback.js';
import {previewReward} from './previewReward.js';

// One player per editor. No publications, manual sends or live playback history.
export function useStudioPreview(doc, theme, snapshot) {
  const [samples,setSamples]=useState({});
  const [play]=useState(createPlayer);
  const [trial,setTrial] = useState(null);
  const [nextPreview] = useState(makeShuffle);
  useEffect(()=>{
    if (!trial || trial.local || trial.effect) return;
    // A mounted alert finishes six seconds after its image loads.
    const timer = setTimeout(finish(trial.id),trial.daydream ? daydreamMs + 3500 : 3200);
    return ()=>clearTimeout(timer);
  },[trial]);

  function finish(id) {
    // An earlier clip can finish after the next audition has already started.
    return () => setTrial(current => current?.id === id ? null : current);
  }
  function testEvent(choice) {
    const custom=doc.rules.find(r=>r.trigger.type===choice.kind&&!r.trigger.slotId);
    if(custom?.enabled && test(custom,choice.quantity??1)) return;
    const shuffle = !custom && doc.inheritAlerts && choice.kind==='sub' && theme.mascot && theme.peachyDaydream;
    const clip = shuffle ? nextPreview(theme.subAnimations) : null;
    const id = crypto.randomUUID();
    setTrial({...choice,id,clip,daydream:!!clip,onFinish:finish(id)});
  }

  function test(item,n,override) {
    const signal=simulation(item,n);
    const id=signal.id;
    const quote=previewReward(signal,snapshot);
    const draft=override?{...doc,rules:[{...item,enabled:true,tiers:[{id:'audition',min:1,action:override}]}]}:doc;
    const effect=play(draft,{...signal,...quote});
    if(override && effect) effect.effect.min=n;
    if(!effect)return;
    setTrial({id,effect,kind:signal.type,quantity:n,label:signal.viewer,delta:quote.added,
      onFinish:finish(id)});
    return true;
  }

  const playing=trial?.effect?.effect;
  const liveProps=playing && doc.rules.find(r=>r.id===playing.rule)?.tiers.find(t=>t.min===playing.min)?.action;
  const localTrial=liveProps?.type && liveProps.type===playing.type
    ? {...trial,effect:{...trial.effect,effect:{...playing,props:liveProps.props}}}:trial;
  return {samples, setSamples, trial, setTrial, test, testEvent, stageTrial:trial?.local ? null : localTrial};
}
