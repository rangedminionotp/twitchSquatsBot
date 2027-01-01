import {useState} from 'react';
import {Send} from 'lucide-react';
import {createPlayer, simulation} from '../../shared/overlay/playback.js';
import {ruleName, sorted} from '../model/document.js';
import {assets, catalog} from '../../shared/overlay/catalog.js';

export function SavedRules({theme,revision,mutate,busy}) {
  const [draw]=useState(createPlayer);
  const [result,setResult]=useState('');
  const doc=theme.template;
  const available=doc?.rules.filter(rule=>rule.enabled);
  if (!available?.length) return null;
  async function broadcast(rule,tier) {
    const event=draw(doc,simulation(rule,tier.min));
    if (!event) return;
    const sent=await mutate('/api/overlay/preview-rule',{revision,rule_id:rule.id,tier_id:tier.id,clip:event.clip??null});
    const name=assets[event.clip]?.title??catalog.actions[tier.action.type].title;
    setResult(sent?.queued?'Sent · '+name:'Could not send. Check the saved overlay.');
  }
  return <details className="st-broadcast">
    <summary>Send a saved rule</summary>
    {available.map(rule=><div className="st-choice" key={rule.id}>
      <strong>{ruleName(rule,doc)}</strong>
      {sorted(rule.tiers).map(tier=><button type="button" disabled={busy} key={tier.id}
        onClick={()=>broadcast(rule,tier)}><Send size={14}/>{tier.min}{tier.exact?'':'+'}</button>)}
    </div>)}
    <span role="status">{result}</span>
  </details>;
}
