import {useOverlay} from './feed/useOverlay.js';
import {localOverlayData} from './feed/data.js';
import {CloudOverlayView} from './cloud/CloudOverlayView.jsx';
import {OverlayView} from './local/OverlayView.jsx';
import {RefreshOverlayView} from './local/RefreshOverlayView.jsx';

export function CounterApp({route}) {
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
