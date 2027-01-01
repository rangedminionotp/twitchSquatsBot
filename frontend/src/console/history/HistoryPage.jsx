import copy from '../../resourceProvider/console/CloudConsole.js';
import {Wrapped} from './wrapped/Wrapped.jsx';
import {useReportRevision} from '../shared/reports/useReportRevision.js';
import {leaderboardSection, wrappedSection, recapSection} from '../../shared/navigation/navigation.js';
import {StreamRecap} from './recap/StreamRecap.jsx';
import {activityQuery, rankingQuery} from '../shared/reports/historyQuery.js';
import {backToSource} from '../navigation/useConsoleNavigation.js';
import {HistoryIcon as Icon} from '../shared/reports/HistoryIcon.jsx';
import {ActivityFeed} from './feed/ActivityFeed.jsx';

const tabs = {
  activity: {section:'history', label:'Activity', icon:'activity'},
  recap: {section:recapSection, label:copy.recapTitle, icon:'recap'},
  year: {section:wrappedSection, label:copy.yearTitle, icon:'star'},
};

const tabIds = Object.keys(tabs);

export function HistoryPage({page,navigate,login,avatar,loadHistory,loadActivity,loadRecap,stream,renewalAccess,activityRevision}) {
  const updateKey = useReportRevision(activityRevision);
  const tab = tabIds.find(key=>tabs[key].section===page) ?? 'activity';
  function rememberReview() {
    history.replaceState({...history.state,reviewScroll:window.scrollY},'');
  }
  function onLeaderboard(report) {
    rememberReview();
    navigate(leaderboardSection,{fromReview:true},
      rankingQuery({period:report.year,metric:'added'}));
  }
  function viewActivity(dates, person, metric) {
    rememberReview();
    navigate('history',null,activityQuery({viewer:person?.viewer,
      viewerRef:person?.viewer_ref, dates, filter:metric ? [metric] : []}));
    document.getElementById('tab-activity')?.focus();
  }
  function setTab(next) {
    if (next===tab) return;
    const queries = {...history.state?.queries, [tab]:location.search};
    navigate(tabs[next].section,{queries},queries[next] || '');
  }
  return <main className="workspace history-page">
    {history.state?.fromLeaderboard && tab==='activity' &&
      <button type="button" className="history-back" onClick={backToSource}><Icon name="down"/>Back to Leaderboard</button>}
    <header className="history-heading">
    <h1>History</h1>
    <div className="history-tabs" role="tablist" aria-label="History">
      {tabIds.map(id=><button key={id} type="button" role="tab" id={'tab-'+id}
        aria-selected={tab===id} aria-controls={'panel-'+id} tabIndex={tab===id ? 0 : -1}
        onClick={()=>setTab(id)} onKeyDown={event=>{
          if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
          event.preventDefault();
          const delta = event.key==='ArrowLeft' ? -1 : 1;
          const next = event.key==='Home' ? 'activity' : event.key==='End' ? 'year' :
            tabIds[(tabIds.indexOf(tab)+delta+tabIds.length)%tabIds.length];
          setTab(next);
          document.getElementById('tab-'+next).focus();
        }}><Icon name={tabs[id].icon}/>{tabs[id].label}</button>)}
    </div>
    </header>
    <section className="activity-history" id="panel-activity" role="tabpanel" aria-labelledby="tab-activity" hidden={tab!=='activity'}>
      {tab==='activity' && <ActivityFeed load={loadActivity} avatar={avatar} renewalAccess={renewalAccess} updateKey={updateKey}/>}
    </section>
    <section id="panel-recap" role="tabpanel" aria-labelledby="tab-recap" hidden={tab!=='recap'}>
      {tab==='recap' && <StreamRecap login={login} load={loadRecap} stream={stream}/>}
    </section>
    <section id="panel-year" role="tabpanel" aria-labelledby="tab-year" hidden={tab!=='year'}>
      {tab==='year' && <Wrapped login={login} loadHistory={loadHistory} onLeaderboard={onLeaderboard} updateKey={updateKey}
        onViewer={(viewer,dates,metric)=>viewActivity(dates,viewer,metric)} onDay={day=>viewActivity({day})}/>}
    </section>
  </main>;
}
