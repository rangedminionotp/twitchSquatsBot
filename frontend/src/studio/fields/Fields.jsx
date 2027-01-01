import {useState} from 'react';
import {fieldsFor, optionsFor, sources} from '../../shared/overlay/catalog.js';
import {TextInput} from './TextInput.jsx';
import {Slider} from './Slider.jsx';
import {Toggle} from './Toggle.jsx';
import {Color} from './Color.jsx';
import {Select} from './Select.jsx';
import {Multiple} from './Multiple.jsx';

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
