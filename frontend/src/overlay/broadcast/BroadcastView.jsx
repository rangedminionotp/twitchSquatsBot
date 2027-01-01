import copy from '../../resourceProvider/overlay/BroadcastView.js';
import {BroadcastMascot} from './BroadcastMascot.jsx';
import {BroadcastSupportPrompt} from './BroadcastSupportPrompt.jsx';
import {SupporterLeaderboard} from '../supporters/SupporterLeaderboard.jsx';

const {setTitles} = copy;

export function BroadcastView({data, alert, repId, showLeaderboard, panel}) {
  const {mode, current, fill, owed, completed, last, added, live, supporters} = data;
  if (panel === 'leaderboard') return supporters.length > 0 && <main className="broadcast-scene">
    <div className="broadcast-card broadcast-leaderboard-only"><SupporterLeaderboard supporters={supporters} live={live}/></div>
  </main>;
  if (panel === 'cat') return <main className="broadcast-cat-only">
    <BroadcastMascot mode={mode} repId={repId} supportId={alert?.id}/>
  </main>;
  return <main className="broadcast-scene" aria-label={copy.viewLabel} data-mode={mode}>
    <section className="broadcast-card">
      <div className="broadcast-stage">
        <BroadcastMascot mode={mode} repId={repId} supportId={alert?.id}/>
        <div className="broadcast-challenge"><h1>{copy.title}</h1>
          {owed != null && <p className="broadcast-debt">{owed}</p>}
          {current && <div className="broadcast-set"><p className="broadcast-count"><span>{setTitles[mode]}</span><strong>{current.done}{copy.countSeparator}{current.target}</strong></p>
            <div className="broadcast-track" role="progressbar" aria-label={copy.progressLabel} aria-valuemin={0} aria-valuemax={current.target} aria-valuenow={current.done}>{fill.map((width, index) => <span key={index}><i style={{width:`${width}%`}}/></span>)}</div></div>}
          {live ? <dl className="broadcast-totals">
            <div><dt>{copy.addedLabel}</dt><dd>{copy.positiveSign}{added}</dd></div>
            {completed != null && <div><dt>{copy.completedLabel}</dt><dd>{completed}</dd></div>}
          </dl> : last != null && <dl className="broadcast-totals">
            <div><dt>{copy.previousStreamLabel}</dt><dd>{last}{copy.completedSuffix}</dd></div>
          </dl>}
        </div>
      </div>
      {showLeaderboard && supporters.length > 0 && <SupporterLeaderboard supporters={supporters} live={live}/>}
      {showLeaderboard && supporters.length === 0 && <BroadcastSupportPrompt/>}
    </section>
    {alert && <div className="broadcast-card broadcast-alert" role="status"><strong>{alert.viewer}</strong><span>{copy.alertPrefix}{alert.added}{copy.alertSuffix}</span></div>}
  </main>;
}
