import {useEffect, useRef} from 'react';
import {mascot} from '../../../../static/cloud/mascot.js';
import {drawWrappedSky} from '../../../../static/cloud/wrappedSky.js';
import {copy} from './resources.js';

export function RuleSource({mode, change, busy}) {
  const sky = useRef(null);
  useEffect(() => {
    const ctx = sky.current.getContext('2d');
    if (ctx) drawWrappedSky(ctx);
  }, []);
  return <div className="account-scene ef-card rule-source">
    <canvas className="account-sky" ref={sky} width="1200" height="555" aria-hidden="true"/>
    <img className="source-cat" src={mascot.rankingFeeder} alt=""/>
    <div className="source-copy">
      <div className="source-choice">
        <label className="ef-heading" htmlFor="triggerMode">{copy.modeLabel}</label>
        <select id="triggerMode" form="rules" disabled={busy} value={mode} onChange={e=>change({trigger_mode:e.target.value})}>
          {['paid','points','both'].map(key=><option key={key} value={key}>{copy[key+'ModeLabel']}</option>)}
        </select>
      </div>
      <p className="ef-caption">{copy.sourceNote[mode]}</p>
    </div>
  </div>;
}
