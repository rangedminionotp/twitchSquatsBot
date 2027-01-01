import {useState} from 'react';
import copy from '../../../resourceProvider/console/InteractionChallenges.js';

export function RewardBinding({type, rewards, busy, onBind}) {
  const [draft, setDraft] = useState(null);
  const value = draft ?? type.reward_id;
  const available = rewards?.some(reward => reward.id === type.reward_id);
  return <div className="interaction-row">
    <label>{type.title}
      <select className="control" value={value} disabled={!rewards || busy} onChange={event => setDraft(event.target.value)}>
        <option value="">{copy.choose}</option>
        {type.reward_id && !available && <option value={type.reward_id}>{copy.current}</option>}
        {rewards?.map(reward => <option key={reward.id} value={reward.id} disabled={!reward.enabled}>{reward.title}</option>)}
      </select>
    </label>
    <button type="button" className="btn btn-secondary" disabled={busy || !rewards || !value || value === type.reward_id}
      onClick={async () => { if (await onBind(type.id, value)) setDraft(null); }}>{copy.save}</button>
    {type.reward_id && <button type="button" className="btn btn-text" disabled={busy}
      onClick={async () => { if (await onBind(type.id, '')) setDraft(null); }}>{copy.unlink}</button>}
  </div>;
}
