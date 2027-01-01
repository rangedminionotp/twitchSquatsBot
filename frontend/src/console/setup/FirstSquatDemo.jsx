import {useState} from 'react';
import {LiftCat} from '../live/mascot/LiftCat.jsx';
import copy from '../../resourceProvider/console/FirstSquatDemo.js';

const target = 3;

export function FirstSquatDemo({busy, error, onComplete, onSetup, completed}) {
  const [reps, setReps] = useState(null);
  const done = completed ? target : reps;
  const started = done !== null;

  function logRep() {
    const next = reps + 1;
    setReps(next);
    if (next === target) onComplete();
  }
  return <section className="card live-console first-squat-demo" aria-labelledby="demoTitle">
    <header className="live-heading">
      <h2 id="demoTitle">{copy.title}</h2>
      {started && <span className="badge">{copy.badge}</span>}
    </header>
    <div className="current-set">
      {started ? <div id="setScore" role="status" aria-label={copy.score(done, target)}>
        <strong id="setDone">{done}</strong><span id="setSeparator" aria-hidden="true">{copy.separator}</span><span id="setTarget">{target}</span>
      </div> : <p>{copy.intro}</p>}
      <LiftCat demo reps={done ?? 0} completed={completed ? target : null}/>
    </div>
    {started && <div className="queue-progress"><progress max={target} value={done} aria-label={copy.progressLabel}/></div>}
    <div className="live-actions">
      {!started && <button className="btn btn-primary" disabled={busy} onClick={() => setReps(0)}>{copy.startButton}</button>}
      {started && !completed && <button className="btn btn-primary" disabled={busy} onClick={logRep}>{copy.logButton}</button>}
      {completed && <button className="btn btn-primary" disabled={busy} onClick={onSetup}>{copy.setupButton}</button>}
    </div>
    {completed && <p role="status" className="hint">{copy.completion}</p>}
    {!completed && <button className="btn btn-text" disabled={busy} onClick={onSetup}>{copy.skipButton}</button>}
    {error && <p role="status" className="hint">{error}</p>}
  </section>;
}
