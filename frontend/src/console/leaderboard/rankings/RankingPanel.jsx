import {EmptyPodium} from './EmptyPodium.jsx';
import {RankingRow} from './RankingRow.jsx';
import {signedCount} from '../../shared/reports/wrappedReport.js';
import {Pagination} from '../../shared/pagination/Pagination.jsx';

export function RankingPanel({list, filters, page, shared, error, changes, onPage, retry, onView, onDiscover}) {
  const {offset, search, metric} = filters;
  const feeders = metric==='forgiven';
  return <section className="ranking-panel" ref={list} tabIndex={-1} aria-label={feeders ? 'Top Feeders' : 'Top Challengers'}>
    {error==='stale' && <p role="status">Showing the last update. Reconnecting…</p>}
    {!shared && error && page && <p role="alert">Couldn’t refresh supporters.
      <button type="button" className="btn btn-text" onClick={retry}>Retry</button>
    </p>}
    <div className="ranking-head" aria-hidden="true">
      <span>Rank</span><span>Supporter</span><span>{feeders ? 'Squats forgiven' : 'Squats added'}</span>
    </div>
    {error && !page ? <p role="alert">Couldn’t load supporters.
      <button type="button" className="btn btn-text" onClick={retry}>Retry</button>
    </p> : !page ? <p role="status">Loading supporters…</p> :
    !page.total ? <p role="status">{!shared && !feeders && <EmptyPodium/>}{search ? 'No matching supporters.' :
      'No ranked supporters in this period.'}</p> :
    <ol start={offset+1}>{page.leaders.map((p,i)=><RankingRow key={p.key ?? p.viewer_ref ?? `${offset+i}:${p.viewer}`}
      person={p} metric={metric} gain={changes?.get(p.key)} onView={onView}
      onDiscover={onDiscover}/>
    )}</ol>}
    {!shared && !search && page?.unattributed>0 && <p className="unranked-note">
      {signedCount(page.unattributed,feeders)} unranked · No viewer was recorded for these squats.
    </p>}
    {page && <Pagination total={page.total} offset={offset} unit="supporters"
      onChange={onPage}/>}
  </section>;
}
