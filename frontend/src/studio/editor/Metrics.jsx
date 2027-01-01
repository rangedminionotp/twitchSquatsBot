import {useState} from 'react';
import {Plus} from 'lucide-react';
import {limits} from '../../shared/overlay/catalog.js';
import {TextField} from '../fields/TextField.jsx';
import {metricUses, layerName, uid, without} from '../model/document.js';

export function Metrics({doc,patch,samples,setSamples}) {
  const [name,setName]=useState('');
  const metrics=doc.slots.filter(s=>s.kind==='metric');
  return <details className="st-metrics">
    <summary>Custom metrics · {metrics.length}</summary>
    <p>Preview values stay here. Live overlays show a dash until a data source is connected.</p>
    {metrics.map(slot=>{
      const uses=metricUses(doc,slot.id);
      return <section key={slot.id}>
        <TextField label="Metric name" required value={slot.label} onChange={label=>
          patch({slots:doc.slots.map(s=>s.id===slot.id?{...s,label}:s)})}/>
        <label className="st-inline">Preview value
          <input type="number" className="control" value={samples[slot.id]??''} onChange={e=>
            setSamples({...samples,[slot.id]:Number.isFinite(e.target.valueAsNumber)?e.target.valueAsNumber:undefined})}/>
        </label>
        {uses.length?<small>Used by {uses.map(l=>layerName(l,doc)).join(', ')}. Change those sources before removing.</small>:
          <button type="button" onClick={()=>patch({slots:without(doc.slots,slot.id)})}>Remove metric</button>}
      </section>;
    })}
    <TextField label="New metric" value={name} onChange={setName}/>
    <button type="button" disabled={!name.trim()||doc.slots.length>=limits.slots}
      onClick={()=>{patch({slots:[...doc.slots,{id:uid(),kind:'metric',label:name.trim()}]});setName('');}}>
      <Plus size={15}/>Add metric</button>
  </details>;
}
