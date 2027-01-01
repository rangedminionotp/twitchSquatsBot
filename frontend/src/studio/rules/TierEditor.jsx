import {useState} from 'react';
import {Plus} from 'lucide-react';
import {catalog, limits, validTierMinimum} from '../../shared/overlay/catalog.js';
import {sorted, update, without, tier} from '../model/document.js';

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
