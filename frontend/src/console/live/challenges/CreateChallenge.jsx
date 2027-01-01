import {useRef, useState} from 'react';
import copy from '../../../resourceProvider/console/InteractionChallenges.js';

export function CreateChallenge({modes, busy, mutate, onCreated, onCancel}) {
  const [title, setTitle] = useState('');
  const [completion, setCompletion] = useState('counted');
  const [target, setTarget] = useState(String(modes.counted.default));
  const previous = useRef(null);
  const goal = modes[completion];

  async function submit(event) {
    event.preventDefault();
    if (busy || !title.trim()) return;
    const values = {title:title.trim(), completion, target:Number(target)};
    const signature = JSON.stringify(values);
    if (previous.current?.signature !== signature) {
      previous.current = {signature, id:crypto.randomUUID()};
    }
    const result = await mutate('/api/interactions/create', {...values, request_id:previous.current.id});
    if (result) onCreated(result.id);
  }

  return <form className="interaction-create" onSubmit={submit}>
    <label>{copy.challengeName}<input className="control" value={title} maxLength={60} required
      onChange={event => setTitle(event.target.value)}/></label>
    <label>{copy.completionMethod}<select className="control" value={completion} onChange={event => {
      const method = event.target.value;
      setCompletion(method);
      setTarget(String(modes[method].default));
    }}>
      {Object.keys(modes).map(mode => <option key={mode} value={mode}>{copy.methods[mode]}</option>)}
    </select></label>
    <label>{copy.goalLabels[goal.unit]}<input className="control" type="number" min={goal.min} max={goal.max}
      step="1" required value={target} onChange={event => setTarget(event.target.value)}/></label>
    <div className="interaction-row">
      <button className="btn btn-primary" disabled={busy || !title.trim()}>{copy.create}</button>
      <button className="btn btn-text" type="button" disabled={busy} onClick={onCancel}>{copy.cancel}</button>
    </div>
  </form>;
}
