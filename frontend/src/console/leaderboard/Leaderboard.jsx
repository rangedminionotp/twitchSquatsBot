import {useState} from 'react';
import {ShareLeaderboard} from './sharing/ShareLeaderboard.jsx';
import {BoardActivity} from './activity/BoardActivity.jsx';
import {PublicRankingBanner} from './banner/PublicRankingBanner.jsx';
import {HistoryIcon as Icon} from '../shared/reports/HistoryIcon.jsx';
import {useLeaderboard} from './useLeaderboard.js';
import {RankingToolbar} from './filters/RankingToolbar.jsx';
import {RankingPanel} from './rankings/RankingPanel.jsx';

const hintKey = 'exerfries:leaderboard:breakdown-seen';

export function Leaderboard({load,onViewer=null,onBack=null,share=null,shared=false,owner=null,
                             supportRevision=null,activityRevision=null}) {
  const {filters, change, years, timezone, canActivity, page, error, channel, changes, list, requestPage, activity} =
    useLeaderboard({load, shared, supportRevision, activityRevision});
  const {period, metric, offset} = filters;
  const [showHint,setShowHint] = useState(()=>{
    if (!shared) return false;
    try { return !localStorage.getItem(hintKey); }
    catch { return true; }
  });
  function rememberBreakdown() {
    setShowHint(false);
    try { localStorage.setItem(hintKey,'1'); }
    catch { /* Storage disabled: keep the hint dismissed for this visit. */ }
  }
  function view(person) {
    history.replaceState({...history.state,rankingScroll:window.scrollY},'');
    onViewer(person,page.dates,metric,page.timezone);
  }

  function onPage(offset) {
    requestPage();
    change({offset});
  }
  if (shared && error===404) return <p role="alert">This leaderboard link is no longer available.</p>;
  // Dashboard rankings report matching supporters and omit ranked totals during search.
  const summary = shared || activity ? page?.summary : page && {supporters:page.total, squats:page.ranked};
  return <main className="workspace history-page leaderboard" data-metric={metric}>
    {onBack && <button type="button" className="history-back" onClick={onBack}>
      <Icon name="down"/>Back to Year in review
    </button>}
    <PublicRankingBanner channel={owner ?? channel} summary={summary} metric={metric}
      action={!shared && <ShareLeaderboard manage={share} period={period} metric={metric}/>}/>
    <RankingToolbar filters={filters} change={change} years={years} timezone={timezone} canActivity={canActivity}/>
    {shared && page?.leaders?.some(person=>person.breakdown?.length>0) &&
      <div className="ranking-hint" aria-hidden={!showHint}>
        <p>Select a supporter to see their contribution breakdown.</p>
      </div>}
    {activity ? <BoardActivity page={page} filters={filters} list={list} error={error}
      onCategory={category=>change({category})} retry={()=>change({offset},true)}
      onPage={onPage}/> :
    <RankingPanel list={list} filters={filters} page={page} shared={shared} error={error} changes={changes}
      retry={()=>change({offset})} onPage={onPage} onView={shared ? undefined : view}
      onDiscover={showHint ? rememberBreakdown : undefined}/>}
  </main>;
}
