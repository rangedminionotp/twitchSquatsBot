import {Check, ChevronRight, CircleHelp, History, Play, RefreshCw} from 'lucide-react';
import {useState} from 'react';

export function ExercisePicker({options, selected, onSelect, disabled=false, compact=false}) {
  return <div className={'tiles'+(compact?' compact':'')} role="group" aria-label="Choose an exercise">
    {options.map(({id, name, reps, art, reward})=>
      <button key={id} disabled={disabled} aria-pressed={selected===id} onClick={()=>onSelect(id)}>
        {art}<i>{selected===id && <Check/>}</i><strong>{name}</strong>
        <span className="row center">{reps} {reps===1?'rep':'reps'}{reward}</span>
      </button>)}
  </div>;
}

export function Earn({options, onStart, paused, onHelp, allowance}) {
  const [selected,pick]=useState(options[0]?.id);
  const move=options.find(item=>item.id===selected);
  return <section className="panel earn">
    <div className="spread"><h2>Earn Paw Coins</h2><button className="flat" onClick={onHelp}><CircleHelp/>How to play</button></div>
    <p>{paused?'The streamer paused Play.':!allowance?'Daily limit reached. You can still practice.':'Choose an exercise. Earn coins for this channel.'}</p>
    <ExercisePicker options={options} selected={selected} onSelect={pick}/>
    <button className="primary wide" disabled={paused||!move} onClick={()=>onStart(selected)}>
      <Play fill="currentColor"/> Start exercise
    </button>
  </section>;
}

export function Wallet({coin,balance,earned,daily,onHistory,earn,unavailable}) {
  return <section className="panel wallet">
    <div className="spread"><h2>Your wallet</h2><button className="flat" onClick={onHistory}><History/>History</button></div>
    <div className="row gold">{coin}<strong>{balance.toLocaleString()}</strong>{balance===1?'Paw Coin':'Paw Coins'}</div>
    <div className="meter" role="progressbar" aria-label="Daily earnings" aria-valuenow={earned} aria-valuemax={daily}>
      <div style={{width:Math.min(100,earned/daily*100)+'%'}}/>
    </div>
    <div className="spread"><small>Earned today</small><b>{earned} / {daily}</b></div>
    {earn && (unavailable ? <p role="status">{unavailable}</p> :
      <button className="wide earn-coins" onClick={earn}>Earn Paw Coins</button>)}
  </section>;
}

export function Spend({rewards,coin,review}) {
  return <section className="panel shop"><h2>Spend Paw Coins</h2>
    {rewards.map(({id,icon,name,hint,price,reason,disabled})=>
      <button key={id} disabled={disabled} className="flat wide" onClick={()=>review(id)}>
        <img alt="" src={icon}/><span>{name}<small>{hint}{reason && ' · '+reason}</small></span>
        <b className="badge">{coin}{price}</b><ChevronRight/>
      </button>)}
  </section>;
}

export function Join({art,joined,paused,reason,toggle}) {
  return <section className="panel revenge">
    <div className="row">{art}<div><h2>Revenge Mode</h2>
      <p>{joined?'You’re in. Watch for an invitation.':'Join to let the streamer challenge you this round.'}</p></div></div>
    <div className="row"><RefreshCw/>{reason||'Reflect available once this round'}</div>
    <button className="wide" disabled={paused} onClick={toggle}>{joined?'Leave round':'Join this round'}</button>
  </section>;
}
