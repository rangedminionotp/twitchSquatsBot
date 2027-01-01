import {useEffect, useRef, useState} from 'react';
import {mascot} from '../../../../../static/cloud/mascot.js';
import {cloudLinks} from '../../../shared/navigation/navigation.js';
import {listenerStatus} from '../setupProgress.js';
import {RadioCat} from '../radio/RadioCat.jsx';

export function LiveEvents({listener, busy, mutate, error}) {
  const [failed,setFailed] = useState(false);
  const status = listenerStatus(listener);
  const waiting = status === 'Connecting…';
  const listening = status === 'Listening';
  const previous = useRef(listening);
  const [connected,setConnected] = useState(false);
  useEffect(()=>{
    setConnected(listening && !previous.current);
    previous.current = listening;
    if (!listening) return;
    const timer = setTimeout(()=>setConnected(false),mascot.radio.duration);
    return ()=>clearTimeout(timer);
  },[listening]);
  async function toggle() {
    setFailed(false);
    const result = await mutate('/api/listener',{enabled:!listener.enabled});
    setFailed(!result);
  }
  return <>
    <div className="setup-radio-status">
      <RadioCat waiting={waiting} connected={connected}/>
      <p className="hint" role="status">{listener.enabled
        ? listening
          ? 'Pausing stops new Twitch rewards from changing your counter.'
          : waiting ? 'Waiting for Twitch to confirm.' : 'Check your Twitch permissions and event settings.'
        : 'Twitch rewards are paused. Events missed while paused won’t be added later.'}</p>
    </div>
    <div className="setup-actions">
      <a className="setup-more" href={cloudLinks.settings+'/live-events#event-listener'}>Event settings ↗</a>
      <button className={listener.enabled ? 'btn btn-secondary' : 'btn btn-primary'} disabled={busy} onClick={toggle}>
        {listener.enabled ? 'Pause listening' : 'Resume listening'}
      </button>
    </div>
    {failed && <p role="alert">{error || 'Could not update listening. Please retry.'}</p>}
  </>;
}
