import {useRef, useState} from 'react';
import {Check, CircleOff, CirclePlay, Gift, Play, Volume2, VolumeX} from 'lucide-react';
import {mascot} from '../../../static/cloud/mascot.js';
import {allSubClips, subClips, stretcherSounds} from '../overlay/daydream.js';
import copy from '../resourceProvider/CloudConsole.js';

function SubPicker({theme,change,previewDream,playing}) {
  const [roll,setRoll] = useState(0);
  const picks = theme.subAnimations;
  const count = picks.length;
  const random = count > 1;
  const Mode = count ? CirclePlay : CircleOff;
  function select(ids) {
    change({subAnimations:ids,peachyDaydream:ids.length>0});
  }
  function toggle(id) {
    select(allSubClips.filter(key=>key===id ? !picks.includes(key) : picks.includes(key)));
  }
  return <section className="sub-picker" aria-label={copy.subAnimations}>
    <div className="design-row">
      <h4>{copy.subAnimations}</h4>
      <div className="sub-actions">
        <button className="btn btn-text" type="button" disabled={count===allSubClips.length}
          onClick={()=>select(allSubClips)}>{copy.selectAll}</button>
        <button className="btn btn-text" type="button" disabled={!count}
          onClick={()=>select([])}>{copy.clearSubs}</button>
      </div>
    </div>
    <p className="ef-caption sub-pick-hint">{copy.subPickHint}</p>
    <div className="sub-tiles">
      {allSubClips.map(id=><div key={id} className="sub-tile" data-kind={id}>
        <button type="button" className="sub-pick" aria-pressed={picks.includes(id)} onClick={()=>toggle(id)}>
          <span className="sender-art"><img alt="" src={mascot.poster(id)}/></span>
          <span className="sub-check" aria-hidden="true">{picks.includes(id) && <Check size={15} strokeWidth={3}/>}</span>
          <span className="sub-name">{subClips[id]}</span>
        </button>
        <button className="sub-audition" type="button" onClick={()=>previewDream(id)}
          aria-label={copy.audition(subClips[id])} title={copy.audition(subClips[id])}>
          {playing===id ? <Volume2 size={18}/> : <Play size={17}/>}
        </button>
      </div>)}
    </div>
    <div className="sub-rule">
      <div className="sub-mode" aria-live="polite" aria-atomic="true">
        {random ? <img key={roll} data-rolling={roll>0} src={mascot.dice} alt=""/> : <Mode size={26} aria-hidden="true"/>}
        <strong>{random ? copy.randomSubs : count ? copy.fixedSub : copy.subsOff}</strong>
        <span className="ef-caption">· {copy.selectedSubs(count)}</span>
      </div>
      <button type="button" className="btn btn-secondary dream-preview" disabled={!count}
        onClick={()=>{if (random) setRoll(r=>r+1); previewDream('shuffle');}}>
        <Play size={15} aria-hidden="true"/>{copy.testSub}
      </button>
      <p className="ef-caption">{!count ? copy.offHint : !theme.mascot ? copy.noCompanion :
        random ? copy.randomHint : copy.fixedHint(subClips[picks[0]])}</p>
    </div>
  </section>;
}

export function AlertControls(props) {
  const {theme,change,playing,previewDream} = props;
  const Sound = theme.alertSounds ? Volume2 : VolumeX;
  return <>
    <SubPicker {...props}/>
    <div className="design-checks sub-audio">
      <label><Sound size={17} aria-hidden="true"/>{copy.alertSounds}
        <input type="checkbox" role="switch" checked={theme.alertSounds}
          onChange={e=>change({alertSounds:e.target.checked})}/></label>
    </div>
    <AlertVolume label="Subs & resubs" field="subVolume" {...{theme,change}} disabled={!theme.alertSounds}/>
    <div className="design-row gift-alert">
      <h4><Gift size={16} aria-hidden="true"/>Stretcher · 5+ gift subs</h4>
      <button className="btn btn-text dream-preview" type="button" onClick={()=>previewDream('stretcher')}
        aria-label={copy.audition('Stretcher')}><Play size={15} aria-hidden="true"/>{copy.previewGift}</button>
    </div>
    <label className="design-select">Stretcher sound<select className="control" value={theme.stretcherSound}
      onChange={e=>change({stretcherSound:e.target.value})}>
      {Object.entries(stretcherSounds).map(([key,name])=><option key={key} value={key}>{name}</option>)}
    </select></label>
    <AlertVolume label="Stretcher" field="stretcherVolume" {...{theme,change}}
      disabled={!theme.alertSounds || theme.stretcherSound==='off'}/>
    <p className="ef-caption" role="status">{playing ? copy.localClip(subClips[playing] ?? 'Stretcher') : copy.localAuditions}</p>
  </>;
}

function AlertVolume({label,field,theme,change,disabled}) {
  const drag = useRef(false);
  const end = ()=>{ drag.current = false; };
  return <label className="alert-volume">
    <span>{label}</span>
    <input type="range" min="0" max="100" value={theme[field]} disabled={disabled}
      aria-label={label} aria-valuetext={theme[field]+'%'}
      onPointerDown={()=>{ drag.current = 'start'; }} onPointerUp={end} onPointerCancel={end} onBlur={end}
      onChange={e=>{
        change({[field]:e.target.valueAsNumber},drag.current===true);
        if (drag.current) drag.current = true;
      }}/>
    <span aria-hidden="true">{theme[field]}%</span>
  </label>;
}
