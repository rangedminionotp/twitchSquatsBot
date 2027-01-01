import copy from '../../resourceProvider/overlay/OverlayView.js';
import periodCopy from '../../resourceProvider/overlay/SupporterLeaderboard.js';

export function SessionStats({data}) {
  return <div className="cloud-session-stats">
      <h2>{data.live ? periodCopy.livePeriodLabel : periodCopy.previousPeriodLabel}</h2>
      <p className="cloud-session-debt">
        <span>{data.completed}{copy.completed2}</span>
        {data.added != null && <span className="cloud-session-added">{copy.sessionAdded(data.added)}</span>}
        {data.removed != null && <span className="cloud-session-forgiven">{copy.sessionRemoved(data.removed)}</span>}
      </p>
    </div>;
}
