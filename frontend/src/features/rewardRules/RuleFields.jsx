import {bindings} from './data.js';
import {copy} from './resources.js';

const paths = {
  sub:'m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z',
  gift:'M3 8h18v4H3zM5 12v8h14v-8M12 8v12M12 8C6 9 5 4 8 4c2 0 4 4 4 4s2-4 4-4c3 0 2 5-4 4z',
  bits:'m12 2 8 9-8 11-8-11zM4 11l8 4 8-4M12 2v13',
  reward:'M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4zM15 7v2m0 2v2m0 2v2',
  tip:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4v10m2.5-8h-3.7a1.5 1.5 0 0 0 0 3h2.4a1.5 1.5 0 0 1 0 3H9.5',
  edit:'m15 5 4 4M4 16 17 3a2.83 2.83 0 0 1 4 4L8 20l-5 1z',
  reset:'M4 4v6h6M4 10a8 8 0 1 1 .6 6',
  links:'M9.5 14.5l5-5M7 11l-2 2a4.95 4.95 0 0 0 7 7l3-3a5 5 0 0 0 0-7M17 13l2-2a4.95 4.95 0 0 0-7-7L9 7a5 5 0 0 0 0 7',
  info:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5m0-9v.5',
};

export function Icon({name}) {
  return name === 'fries' ? <span aria-hidden="true">🍟</span> :
    <svg className="reward-rule-icon" aria-hidden="true" viewBox="0 0 24 24">
      <path d={paths[name === 'bits_bundle' ? 'bits' : name]}/>
    </svg>;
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

export function RateRow({kind,editor,names}) {
  const {draft:{rules,tips},change,openLink} = editor;
  const tip = tips[kind];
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
      tip && !tip.enabled ? <div className="tip-name">{title}
        <a className="tip-connect" href="/dashboard/settings/donations">{copy.connectLabel}</a></div> : title}
    <label className="rule-unit">
      <NumberField value={unit} onValue={v=>patch('unit',v)} decimal={!!tip} id={prefix+'Unit'} disabled={!enabled}
        aria-label={tip?copy.tipAmount(label):label+' · '+copy.everyLabel}/>
      <span>{tip?.currency || copy.unit(kind,unit)}</span>
    </label>
    <label className="rule-amount">{kind==='fries'?'−':'+'}
      <NumberField value={reps} onValue={v=>patch('reps',v)} id={prefix+'Reps'} disabled={!enabled}
        style={{'--digits':Math.max(1,String(reps).length)+'ch'}}
        aria-label={tip?copy.tipSquats(label):label+' · '+copy.squatsLabel}/>
    </label>
    <input type="checkbox" role="switch" id={toggle} aria-label={label} checked={enabled}
      aria-controls={prefix+'Unit '+prefix+'Reps'} onChange={e=>patch('enabled',e.target.checked)}/>
  </div>;
}
