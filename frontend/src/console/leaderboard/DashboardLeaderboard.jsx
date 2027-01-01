import {activityQuery} from '../shared/reports/historyQuery.js';
import {backToSource} from '../navigation/useConsoleNavigation.js';
import {Leaderboard} from './Leaderboard.jsx';

export function DashboardLeaderboard({navigate, load, share, user, supportRevision, activityRevision}) {
  function viewActivity(person, dates, metric, timezone) {
    navigate('history', {fromLeaderboard:true,boardTimezone:timezone}, activityQuery({
      viewer:person.viewer, viewerRef:person.viewer_ref, dates, filter:[metric],
    }));
  }
  return <Leaderboard load={load} share={share}
    owner={{login:user.login, avatar:user.avatar_url, twitch:true, owed:user.owed}}
    supportRevision={supportRevision} activityRevision={activityRevision}
    onBack={history.state?.fromReview ? backToSource : undefined} onViewer={viewActivity}/>;
}
