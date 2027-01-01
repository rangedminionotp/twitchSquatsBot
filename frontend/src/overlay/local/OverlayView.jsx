import copy from '../../resourceProvider/overlay/OverlayView.js';
import {Brand} from './Brand.jsx';
import {Progress} from './Progress.jsx';

export function OverlayView({data}) {
  return <main className="overlay visible" data-state={data.status} aria-label={copy.squatCaptureLiveStats}>
    <div className="top-row"><Brand/><div className={`lock-pill${data.status === 'complete' ? ' complete' : ''}`}>{data.pill}</div></div>
    <div className="totals">
      <div className="total"><div className="total-label"><svg className="icon" aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>{copy.owed}</div><strong>{data.owed}</strong><small>{copy.overallRemaining}</small></div>
      <div className="total done"><div className="total-label"><svg className="icon" aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>{copy.completed}</div><strong>{data.completed}</strong><small>{data.session}</small></div>
    </div>
    <div className="challenge"><div className="count-row"><div className="count-group"><div className="count">{data.count}</div><div className="target">{copy.symbol}{data.target}{copy.reps}</div></div><div className="target">{data.percent}{copy.symbol2}</div></div><Progress percent={data.percent}/><p className="message">{data.message}</p></div>
    <div className="footer"><span>{data.viewer}</span><span>{data.footer}</span></div>
  </main>;
}
