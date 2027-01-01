import {useRef} from 'react';
import {Volume2, VolumeX} from 'lucide-react';
import {mascot} from '../../../../static/cloud/mascot.js';
import {defaultSetVolume} from '../../shared/overlay/setFX.js';
import copy from '../../resourceProvider/console/CloudConsole.js';
import {titles} from './alertCatalog.js';

export function EventCard({group,active,onSelect,theme,change}) {
  const {Icon,label,volume,field,id} = group;
  const count = theme[field].length;
  const value = theme.alertSounds ? theme[volume] : 0;
  const previous = useRef(0);
  const drag = useRef(false);
  const end = ()=>{ drag.current = false; };
  const Sound = value ? Volume2 : VolumeX;
  function setVolume(next,continuous=false) {
    if (value) previous.current = value;
    // Turning up one event must not unmute the other on a legacy muted design.
    const muted = theme.alertSounds ? {} : {alertSounds:true,subVolume:0,stretcherVolume:0,setVolume:0};
    change({...muted,[volume]:next},continuous);
  }
  return <section className="alert-event" data-active={active} data-event={id}>
    <button type="button" className="event-choice" aria-pressed={active} aria-controls="alert-library" onClick={onSelect}>
      <Icon size={19} aria-hidden="true"/>{label}
      <span>{count>1 && <img alt="" src={mascot.dice}/>}
        {id==='gift' && count && theme.giftTiers ? copy.byQuantity :
          count>1 ? copy.randomSubs+' · '+count : count ? titles[theme[field][0]] : copy.subsOff}</span>
    </button>
    <div className="alert-volume">
      <button type="button" aria-label={copy.muteEvent(label,!value)} title={copy.muteEvent(label,!value)}
        onClick={()=>setVolume(value ? 0 : previous.current || (id==='set' ? defaultSetVolume : id==='gift' ? 100 : 70))}><Sound size={18}/></button>
      <span>{copy.volume}</span>
      <input type="range" min="0" max="100" value={value} aria-label={copy.alertVolume(label)} aria-valuetext={value+'%'}
        onPointerDown={()=>{drag.current='start';}} onPointerUp={end} onPointerCancel={end} onBlur={end}
        onChange={e=>{setVolume(e.target.valueAsNumber,drag.current===true); if (drag.current) drag.current=true;}}/>
      <output>{value}%</output>
    </div>
  </section>;
}
