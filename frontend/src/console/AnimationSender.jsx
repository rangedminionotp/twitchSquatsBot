import {useEffect, useState} from 'react';
import {Check, ChevronDown, Eye, Gift, Play, Radio, Volume2, VolumeX} from 'lucide-react';
import {mascot, spriteStyle} from '../../../static/cloud/mascot.js';
import {alertMedia, daydreamMs, previewClips} from '../overlay/daydream.js';
import copy from '../resourceProvider/CloudConsole.js';

function SavedSound({theme}) {
  const subs = Math.round(alertMedia('fry-day',theme).volume * 100);
  const gifts = Math.round(alertMedia('stretcher',theme).volume * 100);
  const Icon = subs || gifts ? Volume2 : VolumeX;
  return <span className="sender-sound">
    <Icon size={16} aria-hidden="true"/>
    {subs || gifts ? copy.animationVolume(subs,gifts) : copy.animationSilent}
  </span>;
}

export function AnimationSender({busy, mutate, theme, onEditAlerts}) {
  const [sent, setSent] = useState(null);
  const [failed, setFailed] = useState(false);
  const duration = previewClips[sent] ? daydreamMs : 2000;
  useEffect(()=>{
    if (!sent) return;
    const timer = setTimeout(()=>setSent(null),duration);
    return ()=>clearTimeout(timer);
  },[sent,duration]);

  async function send(animation) {
    setFailed(false);
    const result = await mutate('/api/overlay/preview', {animation});
    if (result?.queued) setSent(animation);
    else setFailed(true);
  }

  function button([kind,label]) {
    const clip = Object.hasOwn(previewClips,kind);
    const active = sent===kind;
    const Icon = active ? Check : Play;
    return <button type="button" key={kind} data-kind={kind} data-sent={active}
      className={clip ? 'sender-clip' : 'sender-reaction'}
      disabled={busy || active} onClick={()=>send(kind)}>
      {clip ? <span className="sender-art">
        <img src={mascot.poster(kind)} alt="" width="648" height="384"/>
        {kind==='stretcher' && <small><Gift size={13} aria-hidden="true"/>{copy.animationGift}</small>}
      </span> : kind==='fries' ?
        <span className="sender-sprite" style={spriteStyle(mascot.fries)} aria-hidden="true"/> :
        <img className="sender-sprite" src={mascot.surprise.src} alt=""/>}
      <span className="sender-caption">{label}
        <Icon size={16} aria-hidden="true" strokeWidth={2}/>
      </span>
      {active && <span className="sender-progress" style={{animationDuration:duration+'ms'}}/>}
    </button>;
  }

  return <details className="card animation-sender" open>
    <summary>
      <span className="ef-heading"><Radio size={20} aria-hidden="true"/>{copy.animationSendTitle}</span>
      <span className="sender-visibility"><Eye size={15} aria-hidden="true"/>{copy.animationVisibility}</span>
      <ChevronDown size={18} className="chevron" aria-hidden="true"/>
    </summary>
    <div className="sender-help">
      <p className="ef-caption">{copy.animationPreviewHelp}</p>
      {onEditAlerts && <button type="button" className="btn btn-text" disabled={busy}
        onClick={onEditAlerts}>{copy.editSubRotation}</button>}
    </div>
    <div className="sender-meta">
      <h3>{copy.animationSubs} <span>· {daydreamMs/1000}s</span></h3>
      <SavedSound theme={theme ?? {}}/>
    </div>
    <div className="sender-grid" role="group" aria-label={copy.animationSubs}>
      {Object.entries(previewClips).map(button)}
    </div>
    <div className="sender-footer">
      <h3>{copy.animationReactions}</h3>
      <div role="group" aria-label={copy.animationReactions}>
        {Object.entries(copy.animationPreviews).map(button)}
      </div>
      <span role="status" data-failed={failed}>{failed ? copy.animationPreviewFailed :
        sent && copy.animationPreviewSent(previewClips[sent] ?? copy.animationPreviews[sent])}</span>
    </div>
  </details>;
}
