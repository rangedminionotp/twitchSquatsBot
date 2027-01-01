import {HistoryIcon as Icon} from '../../shared/reports/HistoryIcon.jsx';
import {endSearchEdit} from '../../navigation/useConsoleNavigation.js';
import {PeriodPicker} from './PeriodPicker.jsx';

export function RankingToolbar({filters, change, years, timezone, canActivity}) {
  const {period, search, metric} = filters;
  const periodPicker = <PeriodPicker period={period} years={years} timezone={timezone}
    onChange={period=>change({period})}/>;
  const searchBox = <label><Icon name="search"/>
    <input className="control" type="search" placeholder="Find a viewer" aria-label="Search supporters"
      value={search} maxLength={100} onBlur={endSearchEdit} onChange={e=>change({search:e.target.value})}/>
  </label>;
  const tabs = <div className="ranking-metrics" role="group" aria-label="Leaderboard type">
    <button type="button" aria-pressed={metric==='added'} onClick={()=>metric!=='added' && change({metric:'added'})}>
      <Icon name="sets"/>Top Challengers
    </button>
    <button type="button" aria-pressed={metric==='forgiven'} onClick={()=>metric!=='forgiven' && change({metric:'forgiven'})}>
      <Icon name="fries"/>Top Feeders
    </button>
    {canActivity && <button type="button" aria-pressed={metric==='activity'} onClick={()=>metric!=='activity' && change({metric:'activity'})}>
      <Icon name="activity"/>Activity
    </button>}
  </div>;
  return <div className="public-toolbar">{tabs}<div className="ranking-filters">{searchBox}{periodPicker}</div></div>;
}
