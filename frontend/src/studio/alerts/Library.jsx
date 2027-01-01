import {Check, Play, Volume2} from 'lucide-react';
import copy from '../../resourceProvider/console/CloudConsole.js';
import {titles, poster} from './alertCatalog.js';
import {GiftTiers} from './GiftTiers.jsx';

export function Library({group,picks,select,playing,audition,theme,change}) {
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
