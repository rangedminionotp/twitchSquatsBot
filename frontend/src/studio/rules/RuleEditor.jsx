import {Trash2, Play} from 'lucide-react';
import {Fields} from '../fields/Fields.jsx';
import {catalog} from '../../shared/overlay/catalog.js';
import {update, action, ruleName} from '../model/document.js';
import {RewardLink} from './RewardLink.jsx';
import {TierEditor} from './TierEditor.jsx';

export function RuleEditor({theme,change,rule,selected,select,test,remove,loadRewards}) {
  const doc=theme.template;
  const trigger=catalog.triggers[rule.trigger.type];
  const slot=doc.slots.find(s=>s.id===rule.trigger.slotId);
  const a=selected.action;
  function patch(fields,continuous) {
    change({template:{...doc,rules:update(doc.rules,rule.id,fields)}},continuous);
  }
  const patchAction=(action,continuous)=>patch({tiers:update(rule.tiers,selected.id,{action})},continuous);
  return <>
    <div className="st-inline"><h3>Rule settings</h3>
      <button type="button" aria-label="Remove rule" onClick={remove}><Trash2 size={17}/></button></div>
    <label className="st-inline"><strong>{ruleName(rule,doc)}</strong>
      <input type="checkbox" role="switch" aria-label="Enable rule" checked={rule.enabled} onChange={e=>patch({enabled:e.target.checked})}/></label>
    <div className="st-inline">Trigger <span>{trigger.title}</span></div>
    {trigger.tipProvider&&<p className="ef-caption">The full tip amount selects the tier. The caption shows squats
      after bonuses and <a href="/dashboard/settings/donations">squat limits</a>. Only tips that add squats trigger live alerts.</p>}
    {slot&&<RewardLink {...{slot,doc,change,loadRewards}} bindings={theme.bindings}/>}
    <Fields definition={trigger} slots={doc.slots} values={rule.trigger.props}
      patch={(values,c)=>patch({trigger:{...rule.trigger,props:{...rule.trigger.props,...values}}},c)}/>
    <TierEditor key={selected.id} {...{rule,selected,select,patch}}/>
    <label className="st-inline st-divider">Action
      <select className="control" value={a.type} onChange={e=>patchAction(action(e.target.value))}>
        {Object.entries(catalog.actions).map(([id,d])=><option key={id} value={id}>{d.title}</option>)}
      </select>
    </label>
    <Fields key={a.id} definition={catalog.actions[a.type]} slots={doc.slots} values={a.props} eventKind={rule.trigger.type}
      patch={(values,c)=>patchAction({...a,props:{...a.props,...values}},c)}
      audition={id=>test(rule,selected.min,{...a,props:{...a.props,picks:[id],mode:'single'}})}/>
    {!theme.alertSounds&&<p className="ef-caption">Alert sounds are muted in Appearance.</p>}
    <button type="button" className="btn btn-secondary" disabled={!rule.enabled} onClick={()=>test(rule,selected.min)}>
      <Play size={16}/>Preview rule</button>
    {!rule.enabled&&<small>Enable this rule to test it.</small>}
  </>;
}
