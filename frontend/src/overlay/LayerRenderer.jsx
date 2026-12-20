import {CloudRewardMascot} from './CloudRewardMascot.jsx';
import {RotatingSupporters} from './RotatingSupporters.jsx';
import {useOverlayRotation} from './useOverlayRotation.js';
import {metrics,sources} from '../studio/catalog.js';

function Counter({p,read,names}) {
  const n=read(p.source);
  return <><div className="cloud-label">{p.label||names[p.source]}</div>
    <strong className="cloud-debt" style={{fontSize:p.size}}>{n==null?'—':p.group?n.toLocaleString('en-US'):n}</strong></>;
}
function Progress({p,read,state}) {
  const value=read(p.value),target=read(p.max);
  const ready=target>0 && value!=null;
  return <div className="studio-progress"><div>{p.label}{state?.challenge?.status==='paused' && ' · Paused'}
    <strong>{ready?value+' / '+target:'Not set'}</strong></div>
    {ready && <progress style={{height:p.height}} value={value} max={target} aria-label={p.label}/>}</div>;
}
function Stats({p,read,names}) {
  return <div className="studio-stats">{p.values.map(key=><span key={key}>{names[key]} <strong>{read(key)??'—'}</strong></span>)}</div>;
}
function Cat({p,cat}) {
  return <div style={{maxWidth:p.size,margin:'auto'}}><CloudRewardMascot {...cat} cat={p.cat}/></div>;
}
function Text({p}) {
  return <div style={{textAlign:p.align,fontSize:p.size}}>{p.text}</div>;
}
function Top({p,state,data}) {
  const limit=rows=>rows?.slice(0,p.limit);
  return <div data-contributions={p.values}><RotatingSupporters supporters={limit(state?.supporters)}
    latest={state?.latest_supporter} live={data.live}
    periods={{weekly:limit(state?.supporter_periods?.weekly),monthly:limit(state?.supporter_periods?.monthly)}}/></div>;
}
function Period({p,read,names}) {
  const keys=p.rotate?['today','week','month']:['today'];
  const key=keys[useOverlayRotation(keys.length)];
  return <div>{names[key]} <strong>{read(key)??'—'}</strong></div>;
}
const renderers={count:Counter,progress:Progress,stats:Stats,cat:Cat,text:Text,top:Top,period:Period,session:({session})=>session};

export function LayerRenderer({doc,state,data,editor,...rest}) {
  const names=sources(doc.slots).metrics;
  function read(key) {
    if (!metrics[key]) return editor?.samples[key];
    if (key==='completed') return data.completed;
    return metrics[key][1].split('.').reduce((v,k)=>v?.[k],state);
  }
  const visible=doc.layers.filter(item=>item.visible);
  return <div className="studio-stack">
    {!visible.length&&editor&&<div className="studio-empty">Add or show a layer to start.</div>}
    {visible.map(item=>{
      const Component=renderers[item.type];
      const select=()=>editor?.select(item.id);
      return Component && <div key={item.id} data-layer={item.type} className="studio-layer"
        {...(editor?.select && {role:'button',tabIndex:0,'aria-label':'Edit '+(names[item.props.source]||item.type),
          'aria-pressed':item.id===editor.selected,onClick:select,onKeyDown:e=>{
            if (e.key==='Enter'||e.key===' ') {e.preventDefault();select();}
          }})}>
        <Component {...{...rest,read,names,p:item.props,state,data}}/>
      </div>;
    })}
  </div>;
}
