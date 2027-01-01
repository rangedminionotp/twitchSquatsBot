import {assets, mediaName} from '../../../shared/overlay/catalog.js';
import {SetCelebration} from './SetCelebration.jsx';
import {PeachyDaydream} from './PeachyDaydream.jsx';
import {alertMedia} from '../../../shared/overlay/daydream.js';
import {Caption} from './Caption.jsx';

export function Clip({event,props,theme,silent,onFinish}) {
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
