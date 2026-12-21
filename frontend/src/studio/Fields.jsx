import {useRef,useState} from 'react';
import {Play,Volume2,VolumeX} from 'lucide-react';
import {limits,fieldsFor,optionsFor,posterPath,sources} from './catalog.js';
import {validText} from './validation.js';

export function TextField({label,value,onChange,maxLength=limits.nameLength,required=false}) {
  const [invalid,setInvalid]=useState(null);
  return <label className="st-field">{label}
    <input className="control" value={invalid??value} maxLength={maxLength} aria-invalid={invalid!==null}
      onChange={e=>{
        const v=e.target.value;
        if(!validText(v,maxLength)||(required&&!v.trim())) {setInvalid(v);return;}
        setInvalid(null);onChange(v);
      }} onBlur={()=>setInvalid(null)}/>
    {invalid!==null && <small role="alert">Enter plain text without links.</small>}
  </label>;
}
function TextInput({field,value,change}) {
  return <TextField {...field} value={value} onChange={change}/>;
}
function Slider({field,value,change}) {
  const moving=useRef(false);
  const gain=useRef(0);
  const reset=()=>{moving.current=false;};
  const Icon=value?Volume2:VolumeX;
  return <div className="st-range">
    {field.audio && <button type="button" aria-label={value?'Mute':'Unmute'} onClick={()=>{
      if(value) gain.current=value;
      change(value?0:gain.current||field.default);
    }}><Icon size={16}/></button>}
    <label>{field.label}
      <input type="range" min={field.min} max={field.max} step={field.step} value={value}
        aria-label={field.label} onPointerDown={()=>{moving.current='start';}} onPointerUp={reset}
        onBlur={reset} onPointerCancel={reset} onChange={e=>{
          change(e.target.valueAsNumber,moving.current===true);
          if(moving.current) moving.current=true;
        }}/>
      <output>{value}{field.unit}</output>
    </label>
  </div>;
}
function Toggle({field,value,change}) {
  return <label className="st-inline">{field.label}<input type="checkbox" role="switch" checked={value}
    onChange={e=>change(e.target.checked)}/></label>;
}
function Color({field,value,change}) {
  return <label className="st-inline">{field.label}<input type="color" value={value} onChange={e=>change(e.target.value)}/></label>;
}
function Select({field,value,change,options}) {
  return <label className="st-inline">{field.label}<select className="control" value={value} onChange={e=>change(e.target.value)}>
    {Object.entries(options).map(([id,label])=><option key={id} value={id}>{label}</option>)}
  </select></label>;
}
function Multiple({field,value,options,change,clips,audition,single,eventKind}) {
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
const controls={text:TextInput,range:Slider,toggle:Toggle,color:Color,select:Select,multi:Multiple,
  clipGrid:props=><Multiple {...props} clips/>};

export function Fields({definition,slots,values,patch,audition,eventKind}) {
  const options=sources(slots);
  const [pending,setPending]=useState(null);
  return fieldsFor(definition,values).map(([key,f])=>{
    const Widget=controls[f.widget??f.kind];
    const constraint=definition.single;
    const single=constraint&&values[constraint.mode]===constraint.value;
    function change(value,continuous=false) {
      if(key===constraint?.mode && value===constraint.value && values[constraint.items].length>1) {
        setPending(key);return;
      }
      setPending(null);
      patch({[key]:value},continuous);
    }
    return <div key={key}>
      <Widget field={f} value={values[key]} {...{change,audition,single,eventKind}} options={optionsFor(f,options)}/>
      {pending===key&&<div className="st-choice" role="group" aria-label="Keep one clip">
        <p>Which clip should stay?</p>
        {values[constraint.items].map(id=><button type="button" key={id} onClick={()=>{
          patch({[key]:constraint.value,[constraint.items]:[id]});setPending(null);
        }}>{options.animations[id]}</button>)}
        <button type="button" onClick={()=>setPending(null)}>Cancel</button>
      </div>}
    </div>;
  });
}
