import copy from '../../resourceProvider/overlay/OverlayView.js';
import {Progress} from './Progress.jsx';

export function RefreshOverlayView({data}) {
  return <main className="overlay visible">
    <div className="top"><div><div className="eyebrow">{copy.liveRedeemChallenge}</div><h1>{copy.squatLock}</h1></div><div className={`pill${data.status === 'complete' ? ' complete' : ''}`}>{data.pill}</div></div>
    <p className="message">{data.message}</p>
    <div className="count-row"><div><div className="count">{data.count}</div><div className="target">{copy.of}{data.target}{copy.squats}</div></div><div className="target">{data.percent}{copy.symbol2}</div></div>
    <Progress percent={data.percent}/><div className="footer"><span>{data.viewer}</span><span>{data.footer}</span></div>
  </main>;
}
