import {useState} from 'react';
import copy from '../../../resourceProvider/console/InteractionChallenges.js';
import {ChallengeCountdown} from '../../../shared/challenges/ChallengeCountdown.jsx';

export function TimedChallenge({item, busy, timerRunning, mutate}) {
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
