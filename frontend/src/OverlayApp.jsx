import {useOverlay} from './overlay/useOverlay.js';
import {localOverlayData} from './overlay/data.js';
import {CloudOverlayView, OverlayView, RefreshOverlayView} from './overlay/OverlayView.jsx';
import {BroadcastView} from './overlay/BroadcastView.jsx';
import {broadcastData, showSupporters} from './overlay/broadcastData.js';
import {useBroadcast} from './overlay/useBroadcast.js';

function BroadcastApp({route}) {
  const {snapshot, alert, completion, repId} = useBroadcast();
  if (!snapshot) return route.panel ? <div hidden/> : null;
  const data = broadcastData(snapshot, completion);
  return <BroadcastView data={data} alert={alert} repId={repId} panel={route.panel} showLeaderboard={showSupporters(route.leaderboard, !!data.current, alert)}/>;
}

function CounterApp({route}) {
  const {state, error} = useOverlay(route);
  if (route.view === 'cloud-overlay') {
    return <CloudOverlayView state={state} error={error}/>;
  }
  if (route.view === 'refresh') {
    if (!state) return null;
    return <RefreshOverlayView data={localOverlayData(state, true)}/>;
  }
  return <OverlayView data={localOverlayData(state || {})}/>;
}

export default function OverlayApp({route}) {
  return route.view === 'overlay' ? <BroadcastApp route={route}/> : <CounterApp route={route}/>;
}
