import {HistoryIcon} from '../../shared/reports/HistoryIcon.jsx';
import {signedCount} from '../../shared/reports/wrappedReport.js';
import {cards} from './activityCards.js';
import {Trend} from './Trend.jsx';

export function Summary({summary,category,onCategory}) {
  return <div className="board-stats" role="group" aria-label="Filter activity">
    {cards.map(([key,label,Symbol])=>{
      const value = summary?.[key];
      const selected = key===category;
      const text = value==null ? '—' : ['added','net'].includes(key)
        ? signedCount(Math.abs(value),value<0) : value.toLocaleString('en-US');
      return <button key={key} type="button" data-group={key}
        aria-pressed={key==='net' ? undefined : selected}
        title={key==='net' ? 'Show all activity types' : 'Filter by '+label}
        onClick={()=>onCategory(selected || key==='net' ? 'all' : key)}>
        <span>{typeof Symbol === 'string' ? <HistoryIcon name={Symbol}/> : <Symbol aria-hidden="true"/>}{label}</span>
        <span><strong className={text.length>7 ? 'long-stat' : undefined}>{text}</strong>
          <Trend values={summary?.trends[key]}/></span>
      </button>;
    })}
  </div>;
}
