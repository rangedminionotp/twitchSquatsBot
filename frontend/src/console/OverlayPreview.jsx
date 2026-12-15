import {useMemo} from 'react';
import {resolveRoute} from '../navigation.js';
import {CloudOverlayView} from '../overlay/OverlayView.jsx';
import {useOverlay} from '../overlay/useOverlay.js';
import copy from '../resourceProvider/OverlayPreview.js';

function LinkedOverlay({url,theme}) {
  const route = useMemo(() => resolveRoute(new URL(url, location.origin).pathname), [url]);
  const {state, error} = useOverlay(route);
  return <CloudOverlayView embedded state={state} error={error} draft={theme}/>;
}

export function OverlayPreview({url, snapshot, preview, theme}) {
  return <div className="inline-overlay-preview" role="group" aria-label={copy.label}>
    {url ? <LinkedOverlay key={url} url={url} theme={theme}/>
      : <CloudOverlayView embedded state={snapshot} localPreview={preview} draft={theme}/>}
  </div>;
}
