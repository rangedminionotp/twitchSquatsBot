import {useEffect, useId, useRef, useState} from 'react';
import {Check, Eye, Play, Radio, Send, Volume2, VolumeX, X} from 'lucide-react';
import {mascot, spriteStyle} from '../../../../static/cloud/mascot.js';
import {AlertTest} from './AlertTest.jsx';
import {groups, poster, titles} from './alertCatalog.js';
import {clipDuration, drawSub, soundDefaults, giftTiers, tierClips} from '../../shared/overlay/daydream.js';
import {defaultSetVolume, setClips, setDuration} from '../../shared/overlay/setFX.js';
import copy from '../../resourceProvider/console/CloudConsole.js';
import {SavedRules} from './SavedRules.jsx';

export function AnimationSender({revision,busy,mutate,theme={},draft,group='sub',beforeOpen}) {
  const dialog = useRef(null);
  const [event,setEvent] = useState(group);
  const {clips,field,volume:volumeField,label} = groups.find(item=>item.id===event);
  const picks = draft?.[field];
  const volume = theme.alertSounds===false ? 0 : theme[volumeField] ?? soundDefaults[volumeField] ?? defaultSetVolume;
  const Sound = volume ? Volume2 : VolumeX;
  const helpId = useId();
  const [rotation,setRotation] = useState({});

  const [receipt,setReceipt] = useState(null);
  const sent = receipt?.animation;
  const [failed, setFailed] = useState(false);
  const duration = setClips[sent] ? setDuration : titles[sent] ? clipDuration(sent) : 2000;
  useEffect(()=>{
    if (!receipt) return;
    const timer = setTimeout(()=>setReceipt(null),duration);
    return ()=>clearTimeout(timer);
  },[receipt,duration]);

  async function send(animation,draw) {
    if (busy || !animation) return;
    setFailed(false);
    const forGift = event==='gift' && (clips.includes(animation) || tierClips.includes(animation));
    const result = await mutate('/api/overlay/preview', forGift ? {animation,kind:'gift'} : {animation});
    if (!result?.queued) { setFailed(true); return; }
    setReceipt(prev=>({animation,event,sequence:(prev?.sequence ?? 0)+1}));
    // Advance only this event's rotation, and only on a successful send.
    if (clips.includes(animation))
      setRotation(prev=>({...prev,[event]:draw ?? {last:animation}}));
  }

  function testSelection() {
    const draw = drawSub(picks,rotation[event]);
    return send(draw.last,draw);
  }

  function button([kind,label]) {
    const tier = giftTiers[kind];
    const clip = clips.includes(kind) || !!tier;
    const active = sent===kind && (!clip || receipt.event===event);
    const Icon = active ? Check : Play;
    return <button type="button" key={kind} data-kind={kind} data-sent={active}
      className={clip ? 'sender-clip' : 'sender-reaction'}
      disabled={busy} onClick={()=>send(kind)}>
      {clip ? <span className="sender-art">
        <img src={poster(kind)} alt=""/>
      </span> : kind==='fries' ?
        <span className="sender-sprite" style={spriteStyle(mascot.fries)} aria-hidden="true"/> :
        <img className="sender-sprite" src={mascot.surprise.src} alt=""/>}
      <span className="sender-caption">{tier ? <span>{copy.giftCount(tier.quantity)} · {label}</span> : label}
        <Icon size={16} aria-hidden="true" strokeWidth={2}/>
      </span>
      {active && <span key={receipt.sequence} className="sender-progress" style={{animationDuration:duration+'ms'}}/>}
    </button>;
  }

  return <>
    <button type="button" className="btn btn-secondary open-sender" aria-haspopup="dialog" onClick={()=>{
      beforeOpen?.();
      setEvent(group);
      dialog.current.showModal();
    }}><Send size={16} aria-hidden="true"/>{copy.sendManually}</button>
    <dialog className="animation-sender" ref={dialog} aria-label={copy.animationSendTitle} aria-describedby={helpId}>
      <header className="sender-title">
        <span className="ef-heading"><Radio size={20} aria-hidden="true"/>{copy.animationSendTitle}</span>
        <button type="button" className="sender-close" aria-label={copy.closeSender} onClick={()=>dialog.current.close()}><X size={18}/></button>
      </header>
      <div className="sender-help">
        <span className="sender-visibility"><Eye size={15} aria-hidden="true"/>{copy.animationVisibility}</span>
        <p className="ef-caption" id={helpId}>{copy.animationPreviewHelp}</p>
      </div>
      <SavedRules {...{theme,revision,mutate,busy}}/>
      <div className="sender-meta">
        <div className="sender-heading">
          <select className="control" aria-label={copy.alertType} value={event}
            onChange={e=>setEvent(e.target.value)} disabled={busy}>
            {groups.map(item=><option key={item.id} value={item.id}>{item.id==='gift' ? copy.animationGift : item.label}</option>)}
          </select>
          <span className="sender-sound"><Sound size={16} aria-hidden="true"/>{copy.savedVolume(volume)}{event==='gift' && theme.stretcherSound==="off" && copy.silentStretcher}</span>
        </div>
        {picks && <div className="sender-rotation" role="group" aria-label={copy.animationSendTitle}>
          <AlertTest count={picks.length} label={event==='set' ? copy.testSet : event==='gift' ? copy.testGift : copy.testSub}
            onTest={testSelection} busy={busy} description={helpId}/>
        </div>}
      </div>
      {event==='gift' && <>
        <h3>{copy.giftTiers}</h3>
        <div className="sender-grid gift-tier-grid" role="group" aria-label={copy.giftTiers}>
          {tierClips.map(id=>button([id,titles[id]]))}
        </div>
        <h3>{copy.defaultGifts} · {copy.giftCount(5)}</h3>
      </>}
      <div className="sender-grid" role="group" aria-label={label}>
        {clips.map(id=>button([id,titles[id]]))}
      </div>
      <div className="sender-footer">
        <h3>{copy.animationReactions}</h3>
        <div role="group" aria-label={copy.animationReactions}>
          {Object.entries(copy.animationPreviews).map(button)}
        </div>
        <span role="status" data-failed={failed}>{failed ? copy.animationPreviewFailed :
          sent && copy.animationPreviewSent(titles[sent] ?? copy.animationPreviews[sent])}</span>
      </div>
    </dialog>
  </>;
}
