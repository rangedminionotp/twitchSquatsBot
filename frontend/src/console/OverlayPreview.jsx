import {useMemo} from 'react';
import {resolveRoute} from '../navigation.js';
import {CloudOverlayView} from '../overlay/OverlayView.jsx';
import {cloudOverlayData} from '../overlay/data.js';
import {useOverlay} from '../overlay/useOverlay.js';
import copy from '../resourceProvider/OverlayPreview.js';

export function OverlayPreview({url, preview}) {
  const route = useMemo(() => resolveRoute(new URL(url).pathname), [url]);
  const {state, error} = useOverlay(route);

  return <div className="inline-overlay-preview" aria-label={copy.label}>
    {state
      ? <CloudOverlayView embedded data={cloudOverlayData(state)} challenge={state.challenge}
          supporters={state.supporters} supporterPeriods={state.supporter_periods} interaction={state.interaction}
          latestSupporter={state.latest_supporter}
          preview={preview} message={error}/>
      : <p role="status">{error || copy.loading}</p>}
  </div>;
}
