import {metrics, sources} from '../../shared/overlay/catalog.js';
import {Counter} from './Counter.jsx';
import {Progress} from './Progress.jsx';
import {Stats} from './Stats.jsx';
import {Cat} from './Cat.jsx';
import {Text} from './Text.jsx';
import {Top} from './Top.jsx';
import {Period} from './Period.jsx';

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
