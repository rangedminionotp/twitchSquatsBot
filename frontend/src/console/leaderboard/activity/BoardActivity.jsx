import {HistoryIcon as Icon} from '../../shared/reports/HistoryIcon.jsx';
import {Pagination} from '../../shared/pagination/Pagination.jsx';
import {signedCount} from '../../shared/reports/wrappedReport.js';
import {cards} from './activityCards.js';
import {Summary} from './Summary.jsx';
import {Feed} from './Feed.jsx';

export function BoardActivity({page,filters,list,error,onCategory,onPage,retry}) {
  const {category='all',offset,search} = filters;
  const summary = page?.summary;
  const limited = summary?.deducted!=null && summary.deducted!==summary.completed;
  return <section className="board-activity" aria-label="Activity">
    <Summary summary={summary} category={category} onCategory={onCategory}/>
    {category!=='all' && <div className="board-filter">
      {cards.find(([key])=>key===category)[1]} only
      <button type="button" onClick={()=>onCategory('all')}>Clear filter <Icon name="close"/></button>
    </div>}
    {limited && <p className="board-note">{summary.deducted.toLocaleString('en-US')} of {summary.completed.toLocaleString('en-US')} reps reduced squats owed. Reps at zero still count toward Completed.</p>}
    <div className="board-feed" ref={list} tabIndex={-1} role="region" aria-label="Activity feed">
      {error && <p role="alert">{page ? 'Couldn’t refresh activity.' : 'Couldn’t load activity.'}
        <button type="button" className="btn btn-text" onClick={retry}>Retry</button>
      </p>}
      {page?.pending && <p role="status">Activity has changed. <button className="btn btn-text" type="button" onClick={retry}>Update this page</button></p>}
      {!page ? !error && <p role="status">Loading activity…</p> :
        !page.total ? <p role="status">{search ? 'No matching activity for this viewer.' : 'No activity in this period.'}</p> :
        <Feed page={page} offset={offset}/>}
      {page && <Pagination total={page.total} offset={offset} unit="events" onChange={onPage}/>}
    </div>
    <p className="board-note">Net change = Added − Completed − Forgiven{summary?.system ? ' + System ('+signedCount(summary.system)+')' : ''}. This excludes private adjustments and can differ from the change in squats owed.</p>
  </section>;
}
