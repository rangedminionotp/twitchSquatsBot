import {Copy, ArrowUp, ArrowDown, Trash2} from 'lucide-react';
import {catalog, limits} from '../../shared/overlay/catalog.js';
import {Fields} from '../fields/Fields.jsx';
import {duplicate, move, without} from '../model/document.js';
import {Metrics} from './Metrics.jsx';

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
