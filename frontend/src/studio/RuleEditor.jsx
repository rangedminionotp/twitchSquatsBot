import {useEffect,useState} from 'react';
import {Trash2,Play,Plus,RefreshCw} from 'lucide-react';
import {Fields,TextField} from './Fields.jsx';
import {catalog,limits,validTierMinimum} from './catalog.js';
import {sorted,update,without,tier,action,ruleName} from './document.js';

function RewardLink({slot,doc,bindings,change,loadRewards}) {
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
export function TierEditor({rule,selected,select,patch}) {
  const [draft,setDraft]=useState(null);
  const trigger=catalog.triggers[rule.trigger.type];
  if(!trigger.unit) return null;
  const n=Number(draft?.value);
  const valid=validTierMinimum(n)&&!rule.tiers.some(t=>t.id!==draft?.id&&t.min===n);
  function save() {
    if(!valid)return;
    if(draft.id && draft.id!==selected.id) {setDraft(null);return;}
    const item=draft.id?{...selected,min:n}:tier(n);
    patch({tiers:sorted(draft.id?update(rule.tiers,draft.id,item):[...rule.tiers,item])});
    setDraft(null);select(item);
  }
  return <>
    <div className="st-inline">Minimum {trigger.unit}
      <button type="button" disabled={rule.tiers.length>=limits.tiers} onClick={()=>setDraft({value:''})}><Plus size={14}/>Add tier</button>
    </div>
    <div className="st-choice">
      {sorted(rule.tiers).map(t=><button key={t.id} type="button" aria-pressed={t.id===selected.id}
        onClick={()=>{select(t);setDraft(null);}}>{t.exact?'= ':''}{t.min}{!t.exact&&'+'}</button>)}
      <button type="button" onClick={()=>setDraft({id:selected.id,value:selected.min})}>Edit tier</button>
    </div>
    {draft && <div className="st-choice">
      <input autoFocus type="number" min={limits.tierMinimum} max={limits.tierMaximum} className="control" aria-label="Minimum quantity"
        value={draft.value} onChange={e=>setDraft({...draft,value:e.target.value})}
        onKeyDown={e=>{if(e.key==='Enter')save();}}/>
      <button type="button" disabled={!valid} onClick={save}>{draft.id?'Update':'Add'}</button>
      <button type="button" onClick={()=>setDraft(null)}>Cancel</button>
      {draft.value&&!valid&&<small role="alert">Enter a unique positive quantity.</small>}
    </div>}
    <div className="st-inline">
      <label><input type="checkbox" checked={selected.exact} onChange={e=>
        patch({tiers:update(rule.tiers,selected.id,{exact:e.target.checked})})}/> Exact only</label>
      {rule.tiers.length>1 && <button type="button" onClick={()=>{
        const tiers=without(rule.tiers,selected.id);patch({tiers});setDraft(null);select(tiers[0]);
      }}>Remove tier</button>}
    </div>
  </>;
}
export function RuleEditor({theme,change,rule,selected,select,test,remove,loadRewards}) {
  const doc=theme.template;
  const trigger=catalog.triggers[rule.trigger.type];
  const slot=doc.slots.find(s=>s.id===rule.trigger.slotId);
  const a=selected.action;
  function patch(fields,continuous) {
    change({template:{...doc,rules:update(doc.rules,rule.id,fields)}},continuous);
  }
  const patchAction=(action,continuous)=>patch({tiers:update(rule.tiers,selected.id,{action})},continuous);
  return <>
    <div className="st-inline"><h3>Rule settings</h3>
      <button type="button" aria-label="Remove rule" onClick={remove}><Trash2 size={17}/></button></div>
    <label className="st-inline"><strong>{ruleName(rule,doc)}</strong>
      <input type="checkbox" role="switch" aria-label="Enable rule" checked={rule.enabled} onChange={e=>patch({enabled:e.target.checked})}/></label>
    <div className="st-inline">Trigger <span>{trigger.title}</span></div>
    {trigger.tipProvider&&<p className="ef-caption">The full tip amount selects the tier. The caption shows squats
      after bonuses and <a href="/dashboard/settings/donations">squat limits</a>. Only tips that add squats trigger live alerts.</p>}
    {slot&&<RewardLink {...{slot,doc,change,loadRewards}} bindings={theme.bindings}/>}
    <Fields definition={trigger} slots={doc.slots} values={rule.trigger.props}
      patch={(values,c)=>patch({trigger:{...rule.trigger,props:{...rule.trigger.props,...values}}},c)}/>
    <TierEditor key={selected.id} {...{rule,selected,select,patch}}/>
    <label className="st-inline st-divider">Action
      <select className="control" value={a.type} onChange={e=>patchAction(action(e.target.value))}>
        {Object.entries(catalog.actions).map(([id,d])=><option key={id} value={id}>{d.title}</option>)}
      </select>
    </label>
    <Fields key={a.id} definition={catalog.actions[a.type]} slots={doc.slots} values={a.props} eventKind={rule.trigger.type}
      patch={(values,c)=>patchAction({...a,props:{...a.props,...values}},c)}
      audition={id=>test(rule,selected.min,{...a,props:{...a.props,picks:[id],mode:'single'}})}/>
    {!theme.alertSounds&&<p className="ef-caption">Alert sounds are muted in Appearance.</p>}
    <button type="button" className="btn btn-secondary" disabled={!rule.enabled} onClick={()=>test(rule,selected.min)}>
      <Play size={16}/>Preview rule</button>
    {!rule.enabled&&<small>Enable this rule to test it.</small>}
  </>;
}
