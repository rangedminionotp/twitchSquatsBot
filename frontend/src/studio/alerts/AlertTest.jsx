import {useState} from 'react';
import {CircleOff, CirclePlay, Play} from 'lucide-react';
import {mascot} from '../../../../static/cloud/mascot.js';
import copy from '../../resourceProvider/console/CloudConsole.js';

export function AlertTest({count,onTest,busy=false,description,label}) {
  const [roll,setRoll] = useState(0);
  const random = count > 1;
  const Mode = count ? CirclePlay : CircleOff;
  return <>
    <div className="sub-mode" aria-live="polite" aria-atomic="true">
      {random ? <img key={roll} data-rolling={roll>0} src={mascot.dice} alt=""/> : <Mode size={26} aria-hidden="true"/>}
      <strong>{random ? copy.randomSubs : count ? copy.fixedSub : copy.subsOff}</strong>
      <span className="ef-caption">· {copy.selectedSubs(count)}</span>
    </div>
    <button type="button" className="btn btn-secondary dream-preview" disabled={!count || busy}
      aria-describedby={description} onClick={()=>{if (random) setRoll(r=>r+1); onTest();}}>
      <Play size={15} aria-hidden="true"/>{label}
    </button>
  </>;
}
