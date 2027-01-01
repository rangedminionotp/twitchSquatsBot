import {useRef} from 'react';
import {Volume2, VolumeX} from 'lucide-react';

export function Slider({field,value,change}) {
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
