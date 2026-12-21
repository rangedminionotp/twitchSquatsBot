import {useState} from 'react';
import {Copy,ArrowUp,ArrowDown,Trash2,Plus} from 'lucide-react';
import {catalog,limits} from './catalog.js';
import {Fields,TextField} from './Fields.jsx';
import {duplicate,metricUses,layerName,move,uid,without} from './document.js';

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
export function LayerEditor({doc,item,patch,replace,select,samples,setSamples}) {
  const index=doc.layers.indexOf(item);
  const def=catalog.layers[item.type];
  function clone() {
    const layers=duplicate(doc.layers,item.id);patch({layers});select(layers[index+1].id);
  }
  return <>
    <div className="st-inline"><h3>{def.title}</h3>
      <div className="st-choice">
        <button type="button" aria-label="Move up" disabled={!index} onClick={()=>patch({layers:move(doc.layers,item.id,index-1)})}><ArrowUp size={16}/></button>
        <button type="button" aria-label="Move down" disabled={index===doc.layers.length-1}
          onClick={()=>patch({layers:move(doc.layers,item.id,index+1)})}><ArrowDown size={16}/></button>
        <button type="button" aria-label="Duplicate layer" disabled={doc.layers.length>=limits.layers} onClick={clone}><Copy size={16}/></button>
        <button type="button" aria-label="Delete layer" onClick={()=>{patch({layers:without(doc.layers,item.id)});select('');}}><Trash2 size={16}/></button>
      </div>
    </div>
    <label className="st-inline">Visible<input type="checkbox" role="switch" checked={item.visible} onChange={e=>replace(item,{visible:e.target.checked})}/></label>
    <Fields definition={def} values={item.props} slots={doc.slots}
      patch={(values,c)=>replace(item,{props:{...item.props,...values}},c)}/>
    <Metrics {...{doc,patch,samples,setSamples}}/>
  </>;
}
