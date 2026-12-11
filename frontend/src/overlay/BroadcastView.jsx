import {BroadcastMascot} from './BroadcastMascot.jsx';
import {BroadcastSupportPrompt} from './BroadcastSupportPrompt.jsx';
import {SupporterLeaderboard} from './SupporterLeaderboard.jsx';

const setTitles = {counting:'This set', paused:'Paused', complete:'Set complete!'};

export function BroadcastView({data, alert, repId, showLeaderboard, panel}) {
  const {mode, current, fill, owed, completed, last, added, live, supporters} = data;
  if (panel === 'leaderboard') return supporters.length > 0 && <main className="broadcast-scene">
    <div className="broadcast-card broadcast-leaderboard-only"><SupporterLeaderboard supporters={supporters} live={live}/></div>
  </main>;
  if (panel === 'cat') return <main className="broadcast-cat-only">
    <BroadcastMascot mode={mode} repId={repId} supportId={alert?.id}/>
  </main>;
  return <main className="broadcast-scene" aria-label="Squat Capture broadcast" data-mode={mode}>
    <section className="broadcast-card">
      <div className="broadcast-stage">
        <BroadcastMascot mode={mode} repId={repId} supportId={alert?.id}/>
        <div className="broadcast-challenge"><h1>Squats owed</h1>
          {owed != null && <p className="broadcast-debt">{owed}</p>}
          {current && <div className="broadcast-set"><p className="broadcast-count"><span>{setTitles[mode]}</span><strong>{current.done} / {current.target}</strong></p>
            <div className="broadcast-track" role="progressbar" aria-label="Current set" aria-valuemin={0} aria-valuemax={current.target} aria-valuenow={current.done}>{fill.map((width, index) => <span key={index}><i style={{width:`${width}%`}}/></span>)}</div></div>}
          {live ? <dl className="broadcast-totals">
            <div><dt>Added</dt><dd>+{added}</dd></div>
            {completed != null && <div><dt>Completed</dt><dd>{completed}</dd></div>}
          </dl> : last != null && <dl className="broadcast-totals">
            <div><dt>Last stream</dt><dd>{last} completed</dd></div>
          </dl>}
        </div>
      </div>
      {showLeaderboard && supporters.length > 0 && <SupporterLeaderboard supporters={supporters} live={live}/>}
      {showLeaderboard && supporters.length === 0 && <BroadcastSupportPrompt/>}
    </section>
    {alert && <div className="broadcast-card broadcast-alert" role="status"><strong>{alert.viewer}</strong><span>added +{alert.added} squats</span></div>}
  </main>;
}
