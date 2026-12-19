import {useEffect, useId, useRef, useState} from 'react';
import {Check, Eye, Play, Radio, Send, Volume2, VolumeX, X} from 'lucide-react';
import {mascot, spriteStyle} from '../../../static/cloud/mascot.js';
import {SubTest} from './AlertControls.jsx';
import {daydreamMs, drawSub, previewClips, subClips} from '../overlay/daydream.js';
import copy from '../resourceProvider/CloudConsole.js';

export function AnimationSender({busy,mutate,theme={},draft,group='sub',beforeOpen}) {
  const dialog = useRef(null);
  const [gift,setGift] = useState(false);
  const picks = gift ? draft?.giftAnimations : draft?.subAnimations;
  const volume = theme.alertSounds===false ? 0 : gift ? theme.stretcherVolume ?? 100 : theme.subVolume ?? 70;
  const Sound = volume ? Volume2 : VolumeX;
  const helpId = useId();
  const [rotation,setRotation] = useState({});
  const event = gift ? 'gift' : 'sub';
  const [receipt,setReceipt] = useState(null);
  const sent = receipt?.animation;
  const [failed, setFailed] = useState(false);
  const duration = previewClips[sent] ? daydreamMs : 2000;
  useEffect(()=>{
    if (!receipt) return;
    const timer = setTimeout(()=>setReceipt(null),duration);
    return ()=>clearTimeout(timer);
  },[receipt,duration]);

  async function send(animation,draw) {
    if (busy || !animation) return;
    setFailed(false);
    const forGift = gift && Object.hasOwn(previewClips,animation);
    const result = await mutate('/api/overlay/preview', forGift ? {animation,kind:'gift'} : {animation});
    if (!result?.queued) { setFailed(true); return; }
    setReceipt(prev=>({animation,gift:forGift,sequence:(prev?.sequence ?? 0)+1}));
    // After a named sub trial start a fresh bag, avoiding that clip on the next draw.
    if (Object.hasOwn(previewClips,animation))
      setRotation(prev=>({...prev,[event]:draw ?? {last:animation}}));
  }

  function testSub() {
    const draw = drawSub(picks,rotation[event]);
    return send(draw.last,draw);
  }

  function button([kind,label]) {
    const clip = Object.hasOwn(previewClips,kind);
    const active = sent===kind && (!clip || receipt.gift===gift);
    const Icon = active ? Check : Play;
    return <button type="button" key={kind} data-kind={kind} data-sent={active}
      className={clip ? 'sender-clip' : 'sender-reaction'}
      disabled={busy} onClick={()=>send(kind)}>
      {clip ? <span className="sender-art">
        <img src={mascot.poster(kind)} alt="" width="648" height="384"/>
      </span> : kind==='fries' ?
        <span className="sender-sprite" style={spriteStyle(mascot.fries)} aria-hidden="true"/> :
        <img className="sender-sprite" src={mascot.surprise.src} alt=""/>}
      <span className="sender-caption">{label}
        <Icon size={16} aria-hidden="true" strokeWidth={2}/>
      </span>
      {active && <span key={receipt.sequence} className="sender-progress" style={{animationDuration:duration+'ms'}}/>}
    </button>;
  }

  return <>
    <button type="button" className="btn btn-secondary open-sender" aria-haspopup="dialog" onClick={()=>{
      beforeOpen?.();
      setGift(group==='gift');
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
      <div className="sender-meta">
        <div className="sender-heading">
          <select className="control" aria-label={copy.animationSubs} value={event}
            onChange={e=>setGift(e.target.value==='gift')} disabled={busy}>
            <option value="sub">{copy.subscriptions}</option>
            <option value="gift">{copy.animationGift}</option>
          </select>
          <span className="sender-sound"><Sound size={16} aria-hidden="true"/>{copy.savedVolume(volume)}{gift && theme.stretcherSound==="off" && copy.silentStretcher}</span>
        </div>
        {picks && <div className="sender-rotation" role="group" aria-label={copy.animationSendTitle}>
          <SubTest count={picks.length} gift={gift} onTest={testSub} busy={busy} description={helpId}/>
        </div>}
      </div>
      <div className="sender-grid" role="group" aria-label={copy.animationSubs}>
        {Object.entries(gift ? previewClips : subClips).map(button)}
      </div>
      <div className="sender-footer">
        <h3>{copy.animationReactions}</h3>
        <div role="group" aria-label={copy.animationReactions}>
          {Object.entries(copy.animationPreviews).map(button)}
        </div>
        <span role="status" data-failed={failed}>{failed ? copy.animationPreviewFailed :
          sent && copy.animationPreviewSent(previewClips[sent] ?? copy.animationPreviews[sent])}</span>
      </div>
    </dialog>
  </>;
}
