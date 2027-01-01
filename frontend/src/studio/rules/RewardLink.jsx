import {useEffect, useState} from 'react';
import {RefreshCw} from 'lucide-react';
import {TextField} from '../fields/TextField.jsx';
import {update} from '../model/document.js';

export function RewardLink({slot,doc,bindings,change,loadRewards}) {
  const [choices,setChoices]=useState();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(true);
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    let current=true;
    setBusy(true);
    setError('');
    setChoices(undefined);
    loadRewards().then(response=>{if(current)setChoices(response.rewards);})
      .catch(e=>{if(current)setError(e.code ? e.message : 'Could not load Twitch rewards. Try again.');}).finally(()=>{if(current)setBusy(false);});
    return ()=>{current=false;};
  },[slot.id,attempt]); // The request belongs to this slot, not each console refresh.
  const selected=bindings[slot.id]??'';
  const available=choices?.filter(r=>r.enabled)??[];
  const found=available.some(r=>r.id===selected);
  const status=busy ? 'Checking Twitch…'
    : error ? (selected?'Disconnected. ':'')+error
    : selected&&!found ? 'Disconnected. Choose an available reward or clear the link. Your animation settings are kept.'
    : !available.length ? 'No enabled rewards. Create or enable a reward on Twitch, then refresh.'
    : found ? 'Linked. Squat changes are controlled separately in Reward rules.'
    : 'Local preview only. Select a reward to play this rule on redemption.';
  return <>
    <TextField label="Event name" value={slot.label} required onChange={label=>change({template:{...doc,slots:update(doc.slots,slot.id,{label})}})}/>
    <div className="st-field">
      <div className="st-inline">
        <label htmlFor={'reward-'+slot.id}>Twitch reward</label>
        <button type="button" disabled={busy} onClick={()=>retry(n=>n+1)} aria-label="Refresh Twitch rewards">
          <RefreshCw size={14}/>Refresh
        </button>
      </div>
      <select className="control" id={'reward-'+slot.id} aria-describedby={'connection-'+slot.id}
        disabled={busy||(!selected&&!available.length)} value={selected} onChange={e=>{
        const next={...bindings};
        if(e.target.value) next[slot.id]=e.target.value;
        else delete next[slot.id];
        change({bindings:next});
      }}>
        <option value="">Not connected</option>
        {selected&&!found&&<option disabled value={selected}>Saved reward</option>}
        {available.map(r=><option key={r.id} value={r.id}
          disabled={selected!==r.id&&Object.values(bindings).includes(r.id)}>
          {r.title} · {r.cost} pts{available.filter(x=>x.title===r.title).length>1?' · '+r.id:''}
        </option>)}
      </select>
      <span className="ef-caption" role="status" id={'connection-'+slot.id}>{status}</span>
    </div>
  </>;
}
