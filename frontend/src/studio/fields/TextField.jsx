import {useState} from 'react';
import {limits} from '../../shared/overlay/catalog.js';
import {validText} from '../../shared/overlay/validation.js';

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
