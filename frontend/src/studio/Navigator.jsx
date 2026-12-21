import {useState} from 'react';
import {CircleDollarSign,Hash,Cat,Gauge,ChartColumn,Trophy,Type,Calendar,Video,Star,Gift,Gem,Ticket,Dumbbell,Palette,
  Plus,Eye,EyeOff,GripVertical,ChevronDown,Layers,Radio} from 'lucide-react';
import {availableTriggers,catalog,limits,themes} from './catalog.js';
import {layerName,ruleName,layer,move,customizeEvent} from './document.js';

const icons={CircleDollarSign,Hash,Cat,Gauge,ChartColumn,Trophy,Type,Calendar,Video,Star,Gift,Gem,Ticket,Dumbbell};
export function Glyph({definition}) {
  const Icon=icons[definition?.icon]??Radio;
  return <Icon size={16} aria-hidden="true"/>;
}
function Section({title,choices,add,disabled,children}) {
  const [open,setOpen]=useState(false);
  const unavailable=disabled||!choices.length;
  const expanded=open&&!unavailable;
  return <section>
    <div className="st-inline"><h3>{title}</h3>
      <button type="button" aria-expanded={expanded} aria-label={'Add '+title.toLowerCase()} disabled={unavailable}
        onClick={()=>setOpen(!open)}><Plus size={17}/></button>
    </div>
    {expanded&&<div className="st-add">{choices.map(([key,def])=><button type="button" key={key}
      onClick={()=>{add(key);setOpen(false);}}><Glyph definition={def}/>{def.title}</button>)}</div>}
    {children}
  </section>;
}
export function Navigator({theme,doc,patch,replace,select,selected,openLibrary,editRule,change,openDefaults}) {
  const [drag,setDrag]=useState(null);
  const triggers=availableTriggers(doc);
  return <aside className="st-nav st-panel">
    <section>
      <span className="ef-caption">Template</span>
      <button type="button" className="st-current" onClick={openLibrary}>
        <span className={'st-swatch sample-'+theme.palette} style={{backgroundColor:themes[theme.palette].colors[3]}}><Layers size={17}/></span>
        <strong>{doc.name}</strong><ChevronDown size={16}/>
      </button>
      <button type="button" className="st-item" aria-pressed={!selected} onClick={()=>select('')}>
        <Palette size={16}/>Appearance
        <span className="st-colors">{themes[theme.palette].colors.slice(1).map((color,i)=>
          <i key={i} style={{backgroundColor:color}}/>)}</span>
      </button>
    </section>
    <Section title="Layers" choices={Object.entries(catalog.layers)} disabled={doc.layers.length>=limits.layers}
      add={key=>{const item=layer(key);patch({layers:[...doc.layers,item]});select(item.id);}}>
      {doc.layers.map((item,index)=><div key={item.id} draggable className="st-row" data-hidden={!item.visible}
        onDragStart={()=>setDrag(item.id)} onDragEnd={()=>setDrag(null)} onDragOver={e=>e.preventDefault()}
        onDrop={e=>{e.preventDefault();if(drag)patch({layers:move(doc.layers,drag,index)});}}>
        <GripVertical size={14}/>
        <button type="button" className="st-item" aria-pressed={selected===item.id} onClick={()=>select(item.id)}>
          <Glyph definition={catalog.layers[item.type]}/><span>{layerName(item,doc)}</span>
        </button>
        <button type="button" aria-label={(item.visible?'Hide ':'Show ')+layerName(item,doc)}
          onClick={()=>replace(item,{visible:!item.visible})}>{item.visible?<Eye size={16}/>:<EyeOff size={16}/>}</button>
      </div>)}
      {!doc.layers.length&&<small>Add a layer to begin.</small>}
    </Section>
    <Section title="Event rules" choices={triggers}
      add={key=>{const next=customizeEvent(theme,key);change({template:next});editRule(next.rules.at(-1));}}>
      {doc.rules.map(r=><button key={r.id} data-icon={catalog.triggers[r.trigger.type].icon} className="st-item" type="button" aria-pressed={selected===r.id}
        onClick={()=>editRule(r)}>
        <Glyph definition={catalog.triggers[r.trigger.type]}/><span>{ruleName(r,doc)}</span>
        {!r.enabled?<small>Off</small>:r.tiers.length>1?<small>{r.tiers.length} tiers</small>:null}
      </button>)}
      {doc.inheritAlerts&&triggers.filter(([,d])=>d.legacy).map(([key,d])=>
        <button key={key} type="button" className="st-item" onClick={()=>{const next=customizeEvent(theme,key);
          change({template:next});editRule(next.rules.at(-1));}}>
          <Glyph definition={d}/><span>Customize {d.title.toLowerCase()}</span>
        </button>)}
      <button type="button" onClick={openDefaults}>Default alerts</button>
    </Section>
  </aside>;
}
