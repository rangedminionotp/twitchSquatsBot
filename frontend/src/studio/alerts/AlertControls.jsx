import {useRef, useState} from 'react';
import {Clapperboard} from 'lucide-react';
import {stretcherSounds, makeShuffle} from '../../shared/overlay/daydream.js';
import {setGain} from '../../shared/overlay/setFX.js';
import {SetCelebration} from '../../overlay/effects/players/SetCelebration.jsx';
import copy from '../../resourceProvider/console/CloudConsole.js';
import {titles, poster, groups} from './alertCatalog.js';
import {AlertTest} from './AlertTest.jsx';
import {EventCard} from './EventCard.jsx';
import {Library} from './Library.jsx';
import {Audition} from './Audition.jsx';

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
