import {useEffect} from 'react';
import {assets} from '../../../shared/overlay/catalog.js';
import {Clip} from './Clip.jsx';
import {Message} from './Message.jsx';
import {Pulse} from './Pulse.jsx';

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
