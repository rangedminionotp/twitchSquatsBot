import {useMemo} from 'react';
import {resolveRoute} from '../navigation.js';
import {CloudOverlayView} from '../overlay/OverlayView.jsx';
import {useOverlay} from '../overlay/useOverlay.js';
import copy from '../resourceProvider/OverlayPreview.js';
import {simulatedOverlay} from './overlayDesign.js';

function LinkedOverlay({url,theme,trial}) {
  const route = useMemo(() => resolveRoute(new URL(url, location.origin).pathname), [url]);
  const {state, error} = useOverlay(route);
  return <CloudOverlayView embedded state={simulatedOverlay(state,trial)} error={error} draft={theme}/>;
}

export function OverlayPreview({url, snapshot, trial, theme}) {
  return <div className="inline-overlay-preview" role="group" aria-label={copy.label}>
    {url ? <LinkedOverlay key={url} url={url} theme={theme} trial={trial}/>
      : <CloudOverlayView embedded state={simulatedOverlay(snapshot,trial)} draft={theme}/>}
  </div>;
}
