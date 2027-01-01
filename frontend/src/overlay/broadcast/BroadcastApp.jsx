import {BroadcastView} from './BroadcastView.jsx';
import {broadcastData, showSupporters} from './broadcastData.js';
import {useBroadcast} from './useBroadcast.js';

export function BroadcastApp({route}) {
  const {snapshot, alert, completion, repId} = useBroadcast();
  if (!snapshot) return route.panel ? <div hidden/> : null;
  const data = broadcastData(snapshot, completion);
  return <BroadcastView data={data} alert={alert} repId={repId} panel={route.panel} showLeaderboard={showSupporters(route.leaderboard, !!data.current, alert)}/>;
}
