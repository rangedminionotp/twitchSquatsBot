import {useEffect, useRef, useState} from 'react';
import {createSquatCat} from '../../../static/control/js/squat-cat.js';
import {mascot} from '../../../static/cloud/mascot.js';
import copy from '../resourceProvider/FirstSquatDemo.js';

const target = 3;

export function FirstSquatDemo({busy, error, onComplete, onSetup, completed}) {
  const [reps, setReps] = useState(null);
  const done = completed ? target : reps;
  const started = done !== null;
  const still = useRef(null);
  const sprite = useRef(null);
  const cat = useRef(null);
  useEffect(() => {
    const animation = createSquatCat(sprite.current, still.current);
    cat.current = animation;
    return () => animation.destroy();
  }, []);

  function logRep() {
    const next = reps + 1;
    setReps(next);
    cat.current?.rep({manual:true, complete:next === target});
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
      <span className="live-mascot demo-mascot" aria-hidden="true">
        <img ref={still} className="cat-original" src={mascot.lifting} alt=""/>
        <img ref={sprite} className="cat-sprite" src={mascot.tracking} alt="" hidden/>
      </span>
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
