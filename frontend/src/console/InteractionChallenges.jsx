import {useState} from 'react';
import copy from '../resourceProvider/InteractionChallenges.js';
import {cloudLinks} from '../navigation.js';
import {ChallengeCountdown} from '../overlay/ChallengeCountdown.jsx';
import {CreateChallenge} from './CreateChallenge.jsx';

function TimedChallenge({item, busy, timerRunning, mutate}) {
  const {default:defaultSeconds, min, max} = item.goal ??
    {default:item.default_seconds, min:1, max:3600};
  const [duration, setDuration] = useState(String(defaultSeconds));
  const seconds = Number(duration);
  const valid = Number.isInteger(seconds) && seconds >= min && seconds <= max;
  if (item.ends_at != null) return <ChallengeCountdown endsAt={item.ends_at} title={item.title}/>;
  return <form className="interaction-timer" onSubmit={event => {
    event.preventDefault();
    if (!busy && !timerRunning && valid) void mutate('/api/interactions/start', {item_id:item.id, seconds});
  }}>
    <label>{copy.seconds}<input className="control" type="number" min={min} max={max} step="1" required
      value={duration} onChange={event => setDuration(event.target.value)}/></label>
    <button className="btn btn-secondary" disabled={busy || timerRunning || !valid}>{copy.start}</button>
  </form>;
}

function RewardBinding({type, rewards, busy, onBind, onRemove}) {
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
    {type.id.startsWith('custom:') && <button type="button" className="btn btn-text" disabled={busy}
      onClick={()=>{if(confirm('Remove '+type.title+' and its binding?')) onRemove(type.id);}}>Remove</button>}
  </div>;
}

export function InteractionChallenges({data, listening, busy, mutate, loadRewards, error:commandError}) {
  const [rewards, setRewards] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [showBindings, setShowBindings] = useState(false);
  const timerRunning = data.queue.some(item => item.ends_at != null);
  async function load() {
    setLoading(true);
    setError('');
    try { setRewards((await loadRewards()).rewards); }
    catch (failure) { setError(failure.message); }
    finally { setLoading(false); }
  }
  return <section className="interaction-challenges">
    <div className="interaction-heading"><h3>{copy.title}</h3>
      {data.create_modes && !creating && <button className="btn btn-text" type="button"
        onClick={() => setCreating(true)}>{copy.create}</button>}
    </div>
    {creating && <CreateChallenge modes={data.create_modes} busy={busy} mutate={mutate}
      onCancel={() => setCreating(false)} onCreated={() => { setCreating(false); setShowBindings(true); }}/>}
    {data.queue.length ? <ul>{data.queue.map(item => <li key={item.id} className="interaction-row">
      <span>{copy.pending(item.title, item.viewer)}</span>
      {item.completion === 'timed'
        ? <TimedChallenge {...{item, busy, timerRunning, mutate}}/>
        : item.completion === 'counted' || item.goal?.default > 1
          ? <><span>{copy.progress(item.progress, item.goal.default)}</span>
            <button type="button" className="btn btn-secondary" disabled={busy}
              onClick={() => mutate('/api/interactions/progress', {item_id:item.id, count:item.progress + 1})}>
              {item.completion === 'counted' ? copy.logRep : copy.confirmStep}
            </button></>
        : <button type="button" className="btn btn-secondary" disabled={busy}
            onClick={() => mutate('/api/interactions/complete', {item_id:item.id})}>{copy.complete}</button>}
    </li>)}</ul> : <p className="hint">{copy.empty}</p>}
    <details open={showBindings} onToggle={event => setShowBindings(event.currentTarget.open)}>
      <summary>{copy.manage}</summary>
      {!listening && <p className="hint">{copy.listening} <a href={`${cloudLinks.settings}#live-events`}>{copy.eventSettings}</a></p>}
      <button type="button" className="btn btn-secondary" onClick={load} disabled={loading}>{loading ? copy.loading : copy.load}</button>
      {data.types.map(type => <RewardBinding key={type.id} {...{type, rewards, busy}}
        onRemove={kind=>mutate('/api/interactions/remove',{kind})}
        onBind={(kind, reward_id) => mutate('/api/interactions/bind', {kind, reward_id})}/>)}
      {error && <p role="status">{error}</p>}
    </details>
    {commandError && <p role="status">{commandError}</p>}
  </section>;
}
