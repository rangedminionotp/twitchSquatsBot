import {Play, Volume2} from 'lucide-react';
import {giftTiers, tierClips} from '../../shared/overlay/daydream.js';
import copy from '../../resourceProvider/console/CloudConsole.js';
import {titles, poster} from './alertCatalog.js';

export function GiftTiers({active,enabled,change,playing,audition}) {
  return <div className="gift-tiers">
    <label className="auto-start-switch">
      <strong>{copy.giftTiers}</strong>
      <input type="checkbox" role="switch" disabled={!active} checked={active && enabled}
        onChange={e=>change({giftTiers:e.target.checked})}/>
    </label>
    <p className="ef-caption sub-pick-hint">{active ? copy.tierHint : copy.tiersOff}</p>
    <div className="gift-tier-grid">
      {tierClips.map(id=><button key={id} type="button" className="sub-tile" data-kind={id}
        aria-label={copy.audition(titles[id])} onClick={()=>audition(id)}>
        <span className="sender-art"><img alt="" src={poster(id)}/></span>
        <span>{playing===id ? <Volume2 size={15}/> : <Play size={15}/>}{copy.giftCount(giftTiers[id].quantity)}</span>
        <strong>{titles[id]}</strong>
      </button>)}
    </div>
  </div>;
}
