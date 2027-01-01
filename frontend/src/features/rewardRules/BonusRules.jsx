import {useState} from 'react';
import {bonusPreview} from '../../../../static/cloud/rewardMath.mjs';
import {invalidPreview, validUnit} from './model/data.js';
import {copy} from './resources.js';
import {Icon} from './fields/Icon.jsx';
import {NumberField} from './fields/NumberField.jsx';

export function BonusRules({editor}) {
  const {draft,change} = editor;
  const {rules:{bonuses},tips} = draft;
  const [open,setOpen] = useState(null);
  function add() {
    change({bonuses:[...bonuses,{kind:'gift',unit:5,reps:3,enabled:true}]});
    setOpen(bonuses.length);
  }
  return <div id="bonusGroup" className="ef-card rule-card">
    <div className="account-row"><h2 className="ef-heading">{copy.bonusTitle}</h2>
      <button type="button" className="account-text-button" id="addBonus" disabled={bonuses.length>=draft.bonuses.capacity}
        onClick={add}>{copy.addBonusButton}</button>
    </div>
    <div id="bonusRules">{bonuses.map(({kind,enabled,unit,reps},index)=>{
      const tip = tips[kind];
      const title = copy.bonusEvent(kind,unit,tip?.currency);
      const extra = '+'+copy.number(reps)+' '+copy.bonus;
      const update = patch=>change({bonuses:bonuses.map((rule,i)=>i===index?{...rule,...patch}:rule)});
      const id = 'bonusEditor'+index;
      function select(next) {
        update({kind:next,unit:tips[next]?String(unit || 1):validUnit(+unit)?+unit:1});
      }
      return <div className="bonus-item" key={index}>
        <div className="bonus-line">
          <span className="bonus-event"><Icon name={tip?'tip':kind}/>{title}</span><strong>{extra}</strong>
          <button className="edit-bonus" type="button" aria-label={copy.editLabel+' · '+title+' · '+extra}
            aria-expanded={open===index} aria-controls={id} onClick={()=>setOpen(open===index?null:index)}>
            <Icon name="edit"/>
          </button>
          <input type="checkbox" role="switch" checked={enabled} aria-label={copy.toggleLabel+' · '+title}
            onChange={e=>update({enabled:e.target.checked})}/>
        </div>
        <div id={id} className="bonus-editor" hidden={open!==index} onInvalid={()=>setOpen(index)}>
          <select disabled={!enabled} value={kind} onChange={e=>select(e.target.value)} aria-label={copy.eventLabel}>
            {Object.entries(copy.options).map(([key,text])=><option key={key} value={key}>{text}</option>)}
            {Object.entries(tips).map(([key,config])=><option key={key} value={key}>{copy.tipLabel(key,config.currency)}</option>)}
          </select>
          <label>{copy.every}<NumberField aria-label={copy.thresholdLabel} value={unit} decimal={!!tip}
            disabled={!enabled} onValue={v=>update({unit:v})}/></label>
          <label>+<NumberField aria-label={copy.extraLabel} value={reps} disabled={!enabled} onValue={v=>update({reps:v})}/></label>
          {enabled && !invalidPreview(kind,draft) && <output>{tip && !tip.enabled && copy.unlinked}
            {copy.preview(kind,unit,tip?.currency,bonusPreview(kind,unit,draft.rules,tips))}</output>}
          <button type="button" className="account-text-button"
            onClick={()=>{change({bonuses:bonuses.filter((_,i)=>i!==index)});setOpen(null);}}>{copy.removeLabel}</button>
        </div>
      </div>;
    })}</div>
    {!bonuses.length && <p id="noBonuses" className="account-muted">{copy.bonusEmpty}</p>}
  </div>;
}
