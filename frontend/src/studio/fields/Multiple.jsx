import {useState} from 'react';
import {Play} from 'lucide-react';
import {posterPath} from '../../shared/overlay/catalog.js';

export function Multiple({field,value,options,change,clips,audition,single,eventKind}) {
  const [expanded,setExpanded]=useState(false);
  function toggle(id) {
    const next=single?[id]:value.includes(id)?value.filter(x=>x!==id):[...value,id];
    if(next.length>=field.minItems&&next.length<=field.maxItems) change(next);
  }
  return <section className="st-picks">
    <div className="st-inline">{field.label} · {value.length}
      {clips&&<button type="button" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
        {expanded?'Done':'Choose clips'}</button>}</div>
    <div className="st-choices">
      {(clips&&!expanded?value:Object.keys(options)).map(id=><div key={id}>
        <button type="button" aria-pressed={value.includes(id)} onClick={()=>toggle(id)}>
          {clips&&<img src={posterPath(id,eventKind)} alt="" loading="lazy" onError={e=>{e.currentTarget.alt='Missing artwork';}}/>}
          <span>{value.includes(id)&&!single ? (value.indexOf(id)+1)+' · ':''}{options[id]}</span>
        </button>
        {clips&&<button type="button" aria-label={'Preview '+options[id]} onClick={()=>audition(id)}><Play size={14}/></button>}
      </div>)}
    </div>
    {clips&&expanded&&<small>{single?'Select a clip to replace the current one.':'Select clips in playback order.'}</small>}
  </section>;
}
