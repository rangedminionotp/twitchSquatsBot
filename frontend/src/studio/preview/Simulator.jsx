import copy from '../../resourceProvider/console/CloudConsole.js';
import {Monitor,Play} from 'lucide-react';
import {assets,catalog,limits} from '../../shared/overlay/catalog.js';
import {ruleName} from '../model/document.js';
import {match,simulation} from '../../shared/overlay/playback.js';
import {Glyph} from '../navigation/Glyph.jsx';

export function Simulator({doc,rule,quantity,setQuantity,choose,test,trial,children}) {
  const def=rule&&catalog.triggers[rule.trigger.type];
  const hit=rule&&(!def.unit||quantity<=limits.tierMaximum)&&match(doc.rules,simulation(rule,quantity));
  const action=hit?.tier.action;
  const clip=def?.tipProvider && action?.type==='clip' && action.props.picks.length===1
    ? assets[action.props.picks[0]] : null;
  return <section className="st-panel st-simulator">
    <div className="st-inline"><h3><Play size={16}/>{copy.localTrials}</h3><small><Monitor size={14}/>Local only</small></div>
    <div className="st-choice">
      {doc.rules.map(r=><button type="button" key={r.id} data-icon={catalog.triggers[r.trigger.type].icon} aria-pressed={rule===r} onClick={()=>choose(r)}>
        <Glyph definition={catalog.triggers[r.trigger.type]}/>{ruleName(r,doc)}
      </button>)}
    </div>
    {rule&&<div className="st-inline">
      {def.unit&&<label>{def.inputLabel??'Quantity'} <input type="number" className="control"
        step={def.decimal?'0.01':'1'} min={limits.tierMinimum} max={limits.tierMaximum} value={quantity}
        onChange={e=>setQuantity(e.target.value===''?'':e.target.valueAsNumber)}/></label>}
      <small aria-live="polite">{hit?(def.unit?hit.tier.min+(hit.tier.exact?' exact':'+')+' · ':'')+
        (clip?.title??catalog.actions[action.type].title):rule.enabled?'No matching tier':'Rule disabled'}</small>
      <button className="btn btn-secondary" type="button" disabled={!hit} onClick={()=>test(rule,quantity)}><Play size={15}/>Run test</button>
    </div>}
    {doc.rules.length?<details><summary>Quick reactions</summary>{children}</details>:children}
    <p className="ef-caption" role="status">{trial && !trial.local && trial.kind!=='rep' && trial.delta==null
      ? copy.noMatchingRule : copy.localTrialHelp}</p>
  </section>;
}
