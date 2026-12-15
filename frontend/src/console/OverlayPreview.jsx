import {useMemo} from 'react';
import {resolveRoute} from '../navigation.js';
import {CloudOverlayView} from '../overlay/OverlayView.jsx';
import {useOverlay} from '../overlay/useOverlay.js';
import copy from '../resourceProvider/OverlayPreview.js';

function LinkedOverlay({url}) {
  const route = useMemo(() => resolveRoute(new URL(url, location.origin).pathname), [url]);
  const {state, error} = useOverlay(route);
  return <CloudOverlayView embedded state={state} error={error}/>;
}

export function OverlayPreview({url, snapshot, preview}) {
  return <div className="inline-overlay-preview" role="group" aria-label={copy.label}>
    {url ? <LinkedOverlay key={url} url={url}/>
      : <CloudOverlayView embedded state={snapshot} localPreview={preview}/>}
  </div>;
}
