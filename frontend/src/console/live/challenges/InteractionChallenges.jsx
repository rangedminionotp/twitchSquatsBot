import {useState} from 'react';
import copy from '../../../resourceProvider/console/InteractionChallenges.js';
import {cloudLinks} from '../../../shared/navigation/navigation.js';
import {CreateChallenge} from './CreateChallenge.jsx';
import {TimedChallenge} from './TimedChallenge.jsx';
import {RewardBinding} from './RewardBinding.jsx';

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
        onBind={(kind, reward_id) => mutate('/api/interactions/bind', {kind, reward_id})}/>)}
      {error && <p role="status">{error}</p>}
    </details>
    {commandError && <p role="status">{commandError}</p>}
  </section>;
}
