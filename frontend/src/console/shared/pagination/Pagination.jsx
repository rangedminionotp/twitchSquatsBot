import {HistoryIcon as Icon} from '../reports/HistoryIcon.jsx';
import {pageNumbers, pageSize} from './pagination.js';

const format = value=>value.toLocaleString('en-US');

export function Pagination({total,offset,unit,onChange}) {
  const last = Math.ceil(total/pageSize);
  if (last <= 1) return null;
  const current = offset/pageSize + 1;
  function go(number) {
    if (number === current) return;
    onChange((number-1)*pageSize);
  }
  return <footer className="history-pagination">
    <span aria-live="polite"><strong>{format(offset+1)}–{format(Math.min(offset+pageSize,total))}</strong> of {format(total)} {unit}</span>
    <nav aria-label={unit==='events' ? 'Activity pages' : 'Leaderboard pages'}>
      <button type="button" disabled={current===1} onClick={()=>go(current-1)} aria-label="Previous">
        <Icon name="down"/><span>Previous</span>
      </button>
      {pageNumbers(current,last).map((number,i)=>number===null
        ? <span key={'gap-'+i} aria-hidden="true">…</span>
        : <button key={number} type="button" aria-label={'Page '+number}
            aria-current={number===current ? 'page' : undefined} onClick={()=>go(number)}>{number}</button>)}
      <button type="button" disabled={current===last} onClick={()=>go(current+1)} aria-label="Next">
        <span>Next</span><Icon name="down"/>
      </button>
    </nav>
  </footer>;
}
