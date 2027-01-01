import {Ban} from 'lucide-react';
import {mascot} from '../../../../static/cloud/mascot.js';
import copy from '../../resourceProvider/console/CloudConsole.js';

const cats = {classic:['Classic',mascot.resting],lift:['Lifter',mascot.lift.ready],radio:['Radio',mascot.radio.still],none:['None']};

export function CatControls({theme,change}) {
  return <>
    <h4>Choose a companion</h4>
    <div className="design-choices design-cats">
      {Object.entries(cats).map(([key,[name,src]])=>
        <button key={key} type="button" aria-pressed={theme.mascot?key===theme.cat:key==='none'}
          onClick={()=>change(key==='none'?{mascot:false}:{mascot:true,cat:key})}>
          {src ? <img src={src} alt=""/> : <Ban size={42} aria-hidden="true"/>}{name}
        </button>)}
    </div>
    <label className="design-select">Viewer reactions<select className="control" value={theme.animation} disabled={!theme.mascot}
      onChange={e=>change({animation:e.target.value})}>
      {Object.entries(copy.animationOptions).map(([key,name])=><option key={key} value={key}>{name}</option>)}
    </select></label>
    <p className="ef-caption">The Lifter squats with you. Choose set celebrations in Alerts.</p>
  </>;
}
