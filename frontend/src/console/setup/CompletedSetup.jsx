import {useId, useState} from 'react';
import {mascot} from '../../../../static/cloud/mascot.js';
import {isOfflinePreview} from '../../shared/navigation/navigation.js';
import {listenerStatus, setupRows as rows, steps} from './setupProgress.js';
import {ViewerRewards} from '../live/rewards/ViewerRewards.jsx';
import {Chevron} from './steps/Chevron.jsx';
import {RowLabel} from './steps/RowLabel.jsx';
import {LimitRow} from './steps/LimitRow.jsx';
import {Permissions} from './steps/Permissions.jsx';
import {LiveEvents} from './steps/LiveEvents.jsx';
import {QuickOverlay} from './steps/QuickOverlay.jsx';

export function CompletedSetup(props) {
  const {snapshot, toggleRef, busy, saveDaily, error, rewardEditor} = props;
  const [review,setReview] = useState(false);
  const [active,setActive] = useState(null);
  const checklistId = useId();
  const listener = snapshot.event_listener;
  const status = listenerStatus(listener);
  const panels = {
    authorize:<Permissions granted={snapshot.event_permissions}/>,
    rules:<ViewerRewards editor={rewardEditor} onClose={()=>setActive(current=>current==='rules' ? null : current)}/>,
    overlay:<QuickOverlay {...props}/>,
    listen:<LiveEvents listener={listener} busy={busy} mutate={props.mutate} error={error}/>,
  };
  return <section className="setup-guide setup-complete" aria-label="Channel setup">
    <h2>
      <button type="button" className="setup-complete-bar" ref={toggleRef} aria-expanded={review}
        aria-controls={checklistId} onClick={()=>{setReview(!review); setActive(null);}}>
        <span className="setup-complete-cat"><img src={mascot.setupComplete} alt=""/></span>
        Channel setup complete
        {!review && status !== 'Listening' && <small className="setup-listener-note">{status}</small>}
        <span className="setup-row-action">{review ? 'Hide setup' : 'View setup'}<Chevron/></span>
      </button>
    </h2>
    <ol id={checklistId} hidden={!review}>
      {review && steps.map(key=>{
        const {label,action} = rows[key];
        const simulated = isOfflinePreview() && (key === 'authorize' || key === 'listen');
        const expanded = active === key;
        const panelId = checklistId+'-'+key;
        const toggle = ()=>setActive(current=>current===key ? null : key);
        if (key === 'limit') return <li key={key}>
          <LimitRow daily={snapshot.daily_reps} busy={busy} onSave={saveDaily} error={error}
            editing={expanded} onToggle={toggle} onClose={()=>setActive(current=>current==='limit' ? null : current)}/>
        </li>;
        return <li key={key}>
          <button className="setup-row" type="button" onClick={toggle} aria-expanded={expanded} aria-controls={panelId}>
            <RowLabel>{label}</RowLabel>
            <span className="setup-row-action" aria-live={key==='listen' ? 'polite' : undefined}>
              {simulated ? (key === 'authorize' ? 'Preview only' : status+' · Demo') : action || status}<Chevron/>
            </span>
          </button>
          <div className="setup-panel" id={panelId} hidden={!expanded}>
            {expanded && panels[key]}
          </div>
        </li>;
      })}
    </ol>
  </section>;
}
