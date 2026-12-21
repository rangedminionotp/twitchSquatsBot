import {useEffect} from 'react';
import {assets,catalog,mediaName} from '../studio/catalog.js';
import {SetCelebration} from './SetCelebration.jsx';
import {PeachyDaydream} from './PeachyDaydream.jsx';
import {alertMedia} from './daydream.js';
import copy from '../resourceProvider/OverlayView.js';

function Caption({event}) {
  const {viewer,kind,quantity,added,reps}=event;
  if(kind==='set') return <div className="dream-caption"><strong>{copy.setCelebration}</strong>
    <span>{reps ? copy.setReps(reps):copy.setPreview}</span></div>;
  const label={gift:copy.gifted(quantity),sub:copy.subscribed,resub:copy.resubscribed,bits:quantity+' Bits',
    donation:'tipped '+quantity+(event.currency?' '+event.currency:'')};
  return <div className="dream-caption">
    {viewer && <bdi>{viewer}</bdi>}<span>{label[kind]??catalog.triggers[kind]?.title}</span>
    {added>0 && <strong>{copy.supportAlert(null,added)}</strong>}
    {added<0 && <strong>{copy.sessionRemoved(-added)}</strong>}
  </div>;
}

function Clip({event,props,theme,silent,onFinish}) {
  const {clip}=event;
  const volume=silent||theme.alertSounds===false ? 0:props.volume;
  const style={opacity:props.opacity/100};
  const caption=<Caption event={event}/>;
  if (assets[clip].player==='sprite') return <div className="cloud-daydream" style={style} role="status">
    <SetCelebration clip={clip} gain={volume/100} onFinish={onFinish}/>{caption}
  </div>;
  const media=alertMedia(clip,{...theme,subVolume:volume,stretcherVolume:volume},false,false,event.kind);
  if(assets[clip].posterOnly && !media.src) media.src='/assets/'+mediaName(clip,event.kind)+'.webm';
  return <PeachyDaydream {...{event,media,style,caption,onFinish}}/>;
}
function Message({props}) {
  return <div className="cloud-daydream studio-message" style={{color:props.color}} role="status">{props.message}</div>;
}
function Pulse({props}) {
  return <div className="studio-pulse" style={{color:props.color}}/>;
}
const players={clip:Clip,message:Message,pulse:Pulse};
export function StudioEffect({event,onFinish,...context}) {
  const {type,props}=event.effect;
  const Player=players[type];
  useEffect(()=>{
    const timer=setTimeout(onFinish,event.clip ? assets[event.clip].ms+6000:props.time*1000);
    return ()=>clearTimeout(timer);
  },[event.id,event.clip,onFinish,props.time]);
  return <Player {...{...context,props,event,onFinish}}/>;
}
