import {SupporterAvatar} from '../../../shared/avatars/SupporterAvatar.jsx';
import {signedCount} from '../../shared/reports/wrappedReport.js';

export function Supporters({report,onLeaderboard,onViewer}) {
  const {leaders,contributors,year} = report;
  return <section className="wrapped-leaders" aria-label="Top supporters">
    <header>
      <h3><svg aria-hidden="true" className="history-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 3h12v7a6 6 0 0 1-12 0zM6 5H2v2a5 5 0 0 0 5 5m11-7h4v2a5 5 0 0 1-5 5m-5 4v5m-5 0h10"/>
      </svg>Top supporters</h3>
      <span>Squats added</span>
    </header>
    {leaders.length ? <ol>{leaders.map(p=><li key={p.viewer_ref} value={p.rank}>
      <span className="wrapped-rank">{p.rank}
        {p.rank===1 && <svg aria-hidden="true" viewBox="0 0 20 16" fill="currentColor">
          <path d="M1 3l5 3 4-6 4 6 5-3-2 9H3zM3 14h14v2H3z"/>
        </svg>}
      </span>
      <SupporterAvatar person={p}/>
      {p.viewer_ref ? <button type="button" className="wrapped-viewer" title={p.viewer}
        aria-label={'View activity for '+p.viewer} onClick={()=>onViewer(p,{year},'added')}>{p.viewer}</button>
        : <strong>{p.viewer}</strong>}
      <b>{signedCount(p.added)}</b>
    </li>)}</ol> : <p>No supporters recorded this year.</p>}
    <button type="button" className="view-supporters" onClick={()=>onLeaderboard(report)}>
      View all supporters ({contributors.toLocaleString('en-US')})
    </button>
  </section>;
}
