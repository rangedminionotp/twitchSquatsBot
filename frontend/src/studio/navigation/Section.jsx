import {useState} from 'react';
import {Plus} from 'lucide-react';
import {Glyph} from './Glyph.jsx';

export function Section({title,choices,add,disabled,children}) {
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
