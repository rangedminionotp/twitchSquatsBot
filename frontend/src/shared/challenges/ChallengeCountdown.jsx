import {useEffect, useState} from 'react';
import copy from '../../resourceProvider/console/InteractionChallenges.js';

export function ChallengeCountdown({endsAt, title}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 200);
    return () => clearInterval(timer);
  }, [endsAt]);
  const seconds = Math.max(0, Math.ceil(endsAt - now / 1000));
  return seconds > 0
    ? <span role="timer">{copy.remaining(seconds)}</span>
    : <span>{copy.overlayCompleted(title)}</span>;
}
