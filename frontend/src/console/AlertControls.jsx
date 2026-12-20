import {useEffect, useRef, useState} from 'react';
import {Trophy, Check, CircleOff, CirclePlay, Gift, Play, Star, Clapperboard, Volume2, VolumeX} from 'lucide-react';
import {mascot} from '../../../static/cloud/mascot.js';
import {allSubClips, allGiftClips, previewClips, stretcherSounds, clipDuration, makeShuffle, alertMedia, giftTiers, tierClips} from '../overlay/daydream.js';
import {allSetClips, defaultSetVolume, setClips, setGain} from '../overlay/setFX.js';
import {SetCelebration} from '../overlay/SetCelebration.jsx';
import copy from '../resourceProvider/CloudConsole.js';

export const titles = {...previewClips,...setClips};
export const poster = id=>Object.hasOwn(setClips,id) ? '/assets/'+id+'-poster.png' : mascot.poster(id);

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

export const groups = [
  {id:'sub',label:copy.subscriptions,Icon:Star,field:'subAnimations',volume:'subVolume',clips:allSubClips},
  {id:'gift',label:copy.giftGroup,Icon:Gift,field:'giftAnimations',volume:'stretcherVolume',clips:allGiftClips},
  {id:'set',label:copy.setGroup,Icon:Trophy,field:'setAnimations',volume:'setVolume',clips:allSetClips},
];

function EventCard({group,active,onSelect,theme,change}) {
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

function GiftTiers({active,enabled,change,playing,audition}) {
  return <div className="gift-tiers">
    <label className="auto-start-switch">
      <strong>{copy.giftTiers}</strong>
      <input type="checkbox" role="switch" disabled={!active} checked={active && enabled}
        onChange={e=>change({giftTiers:e.target.checked})}/>
    </label>
    <p className="ef-caption sub-pick-hint">{active ? copy.tierHint : copy.tiersOff}</p>
    <div className="gift-tier-grid">
      {tierClips.map(id=><button key={id} type="button" className="sub-tile" data-kind={id}
        aria-label={copy.audition(titles[id])} onClick={()=>audition(id)}>
        <span className="sender-art"><img alt="" src={poster(id)}/></span>
        <span>{playing===id ? <Volume2 size={15}/> : <Play size={15}/>}{copy.giftCount(giftTiers[id].quantity)}</span>
        <strong>{titles[id]}</strong>
      </button>)}
    </div>
  </div>;
}

function Library({group,picks,select,playing,audition,theme,change}) {
  const {clips,id} = group;
  const title = id==='set' ? copy.setAnimations : id==='gift' ? copy.giftAnimations : copy.subAnimations;
  const count = picks.length;
  function toggle(id) {
    select(clips.filter(key=>key===id ? !picks.includes(key) : picks.includes(key)));
  }
  return <section id="alert-library" className="sub-picker" aria-label={title}>
    {id==='gift' && <GiftTiers active={count>0} enabled={theme.giftTiers} {...{change,playing,audition}}/>}
    <div className="design-row">
      <h4>{id==='gift' ? copy.defaultGifts : title}</h4>
      <div className="sub-actions">
        <button className="btn btn-text" type="button" disabled={count===clips.length}
          onClick={()=>select(clips)}>{copy.selectAll}</button>
        <button className="btn btn-text" type="button" disabled={!count}
          onClick={()=>select([])}>{copy.clearSubs}</button>
      </div>
    </div>
    <p className="ef-caption sub-pick-hint">{id==='set' ? copy.setHint : id==='gift' ? copy.giftHint : copy.subPickHint}</p>
    <div className="sub-tiles">
      {clips.map(id=><div key={id} className="sub-tile" data-kind={id}>
        <button type="button" className="sub-pick" aria-pressed={picks.includes(id)} onClick={()=>toggle(id)}>
          <span className="sender-art"><img alt="" src={poster(id)}/></span>
          <span className="sub-check" aria-hidden="true">{picks.includes(id) && <Check size={15} strokeWidth={3}/>}</span>
          <span className="sub-name">{titles[id]}</span>
        </button>
        <button className="sub-audition" type="button" onClick={()=>audition(id)}
          aria-label={copy.audition(titles[id])} title={copy.audition(titles[id])}>
          {playing===id ? <Volume2 size={18}/> : <Play size={17}/>}
        </button>
      </div>)}
    </div>
  </section>;
}

// Dedicated local player. No overlay signal, subscription or count mutation is sent.
function Audition({clip,theme,gift,trial,onEnd}) {
  const video = useRef(null);
  const [fallback,setFallback] = useState(false);
  const media = alertMedia(clip,theme,true,true,gift?'gift':'sub');
  const src = media.src || alertMedia(clip,{stretcherSound:theme.stretcherSound}).src;
  useEffect(()=>{
    if (!video.current) return;
    video.current.volume = media.volume;
    video.current.muted = !media.volume;
  },[media.volume,src,trial]);
  useEffect(()=>{
    if (!trial) return;
    if (!src || fallback) {
      const timer = setTimeout(onEnd,clipDuration(clip));
      return ()=>clearTimeout(timer);
    }
    const node = video.current;
    node.play().catch(()=>{ if (node===video.current) setFallback(true); });
    return ()=>node.pause();
  },[trial,src,fallback,onEnd,clip]);
  return <div className="audition-stage" data-kind={clip}>
    {!trial ? <img src={poster(clip)} alt=""/> : !src || fallback ?
      <img src={mascot.subscription(clip)} alt=""/> :
      <video ref={video} src={src} controls playsInline aria-label={titles[clip]} onError={()=>setFallback(true)} onEnded={onEnd}/>}
  </div>;
}

export function AlertControls({theme,change,manual,actions,busy,settingsRef,trial,setTrial}) {
  const [group,setGroup] = useState(groups[0]);
  const player = useRef(null);
  const [draw] = useState(()=>({sub:makeShuffle(),gift:makeShuffle(),set:makeShuffle()}));
  const gift = group.id==='gift';
  const celebration = group.id==='set';
  const picks = theme[group.field];
  const count = picks.length;
  const clip = trial?.clip ?? picks[0] ?? group.clips[0];
  function audition(clip) {
    const id = crypto.randomUUID();
    const rect = player.current.getBoundingClientRect();
    if (rect.top<0 || rect.top+Math.min(rect.height,360)>window.innerHeight)
      player.current.scrollIntoView({block:'start'});
    setTrial({id,clip,local:true,end:()=>setTrial(t=>t?.id===id ? null : t)});
  }
  function select(ids) {
    if (!ids.length) setTrial(null);
    change(group.id==='sub' ? {subAnimations:ids,peachyDaydream:!!ids.length} : {[group.field]:ids});
  }
  return <fieldset className="alert-settings" ref={settingsRef} tabIndex={-1} disabled={busy} aria-label={copy.alertSettings}>
    <header className="design-row">
      <h3><Clapperboard size={20} aria-hidden="true"/>{copy.alertSettings}</h3>
      {manual && manual(group.id)}
    </header>
    <div className="alert-events">
      {groups.map(item=><EventCard key={item.id} group={item} active={item===group} {...{theme,change}}
        onSelect={()=>{if (item!==group) {setTrial(null); setGroup(item);}}}/>)}
    </div>
    <div className="alert-layout">
      <Library {...{group,picks,select,audition,theme,change}} playing={trial?.clip}/>
      <section ref={player} className="alert-listen" aria-label={copy.localPreview}>
        <div className="design-row">
          <h4 aria-live="polite">{titles[clip]}</h4>
          <span className="ef-caption">{copy.localPreview}</span>
        </div>
        {celebration ? <div className="audition-stage" data-kind={clip}>
          {trial ? <SetCelebration key={trial.id} clip={clip} gain={setGain(theme)} onFinish={trial.end}/> :
            <img src={poster(clip)} alt=""/>}
        </div> : <Audition key={trial?.id ?? clip} {...{clip,theme,gift,trial}} onEnd={trial?.end}/>}
        {gift && (clip==='stretcher' || picks.includes('stretcher')) && <label className="design-select">{copy.stretcherAudio}
          <select className="control" value={theme.stretcherSound} onChange={e=>change({stretcherSound:e.target.value})}>
            {Object.entries(stretcherSounds).map(([key,name])=><option key={key} value={key}>{name}</option>)}
          </select>
        </label>}
        <div className="sub-rule">
          <AlertTest count={count} label={celebration ? copy.finishSetPreview : gift ? copy.testGift : copy.testSub}
            onTest={()=>audition(draw[group.id](picks))}/>
          <p className="ef-caption">{!count ? copy.offHint : !theme.mascot ? copy.noCompanion :
            gift && theme.giftTiers ? copy.defaultGiftHint :
            count>1 ? copy.randomHint : copy.fixedHint(titles[picks[0]])}</p>
        </div>
      </section>
    </div>
    {actions}
  </fieldset>;
}
