import {CircleDollarSign, Diamond, Gift, Info, Link2, Pencil, Radio, RotateCcw, Star, Ticket} from 'lucide-react';
import {donations, tipConnection} from '../../../../static/cloud/resourceProvider/donations.js';
import {bindings} from './data.js';
import {copy} from './resources.js';

const icons = {
  sub:Star, gift:Gift, bits:Diamond, bits_bundle:Diamond, reward:Ticket, tip:CircleDollarSign,
  edit:Pencil, reset:RotateCcw, links:Link2, info:Info, radio:Radio,
};

export function Icon({name}) {
  if (name === 'fries') return <span className="rule-symbol" data-kind="fries" aria-hidden="true">🍟</span>;
  const Symbol = icons[name];
  return <Symbol className="reward-rule-icon" data-kind={name} aria-hidden="true"/>;
}

export function Columns() {
  return <div className="rule-columns" aria-hidden="true">
    <span>{copy.viewerActionLabel}</span><span>{copy.quantityLabel}</span>
    <span>{copy.squatsLabel}</span><span>{copy.activeLabel}</span>
  </div>;
}

export function NumberField({value,onValue,decimal=false,...props}) {
  return <input type="number" min={decimal?0.01:1} max={decimal?1000000:100000} step={decimal?'any':1}
    required value={value} onChange={e=>onValue(decimal || !e.target.value ? e.target.value : e.target.valueAsNumber)} {...props}/>;
}

export function RateRow({kind,editor,names,connection,worker}) {
  const {draft:{rules,tips},change,openLink} = editor;
  const tip = tips[kind];
  const status = tip && tipConnection(connection, worker);
  const key = suffix => kind+'_'+suffix;
  const prefix = kind==='bits_bundle' ? 'bitsBundle' : kind;
  const enabled = tip ? tip.rate_enabled : rules[key('enabled')];
  const unit = tip ? tip.unit : rules[key('unit')];
  const reps = tip ? tip.squats : rules[key('reps')];
  const label = tip ? copy.tipName(kind) : names[kind];
  const toggle = prefix+'Enabled';
  function patch(field,value) {
    if (tip) {
      const prop = {enabled:'rate_enabled',reps:'squats',unit:'unit'}[field];
      change({}, {...tips,[kind]:{...tip,[prop]:value}});
    } else {
      change({[key(field)]:value});
      if (field==='enabled' && value && bindings[kind] && !rules[bindings[kind]]) openLink(kind);
    }
  }
  const title = <label htmlFor={toggle}><Icon name={tip?'tip':kind}/>{label}</label>;
  return <div className="account-trigger">
    {bindings[kind] ? <button className="reward-name" type="button" id={kind==='fries'?'friesTitle':undefined}
      aria-controls="linkedRewards" title={copy.chooseRewardLabel} onClick={()=>openLink(kind)}>
      <Icon name={kind}/><span>{label}</span></button> :
      tip ? <div className="tip-name">{title}
        <a className="tip-connect" href="/dashboard/settings/donations" id={toggle+'Status'}
          data-state={status} title={copy.tipHelp}>{donations[status]}</a></div> : title}
    <label className="rule-unit">
      <NumberField value={unit} onValue={v=>patch('unit',v)} decimal={!!tip} id={prefix+'Unit'} disabled={!enabled}
        aria-label={tip?copy.tipAmount(label):label+' · '+copy.everyLabel}/>
      <span>{tip?.currency || copy.unit(kind,unit)}</span>
      <span className="mobile-quantity">{copy.quantityLabel}{tip && ' ('+tip.currency+')'}</span>
    </label>
    <label className="rule-amount" data-caption={copy.squatsLabel}>{kind==='fries'?'−':'+'}
      <NumberField value={reps} onValue={v=>patch('reps',v)} id={prefix+'Reps'} disabled={!enabled}
        style={{'--digits':Math.max(1,String(reps).length)+'ch'}}
        aria-label={tip?copy.tipSquats(label):label+' · '+copy.squatsLabel}/>
    </label>
    <input type="checkbox" role="switch" id={toggle} aria-label={tip ? copy.tipRate(label) : label} checked={enabled}
      aria-describedby={tip ? toggle+'Status' : undefined} title={tip ? copy.tipHelp : undefined}
      aria-controls={prefix+'Unit '+prefix+'Reps'} onChange={e=>patch('enabled',e.target.checked)}/>
  </div>;
}
