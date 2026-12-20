import {useMemo} from 'react';
import {resolveRoute} from '../navigation.js';
import {CloudOverlayView} from '../overlay/OverlayView.jsx';
import {useOverlay} from '../overlay/useOverlay.js';
import copy from '../resourceProvider/OverlayPreview.js';
import {simulatedOverlay} from './overlayDesign.js';
import {overlayPath} from './verifyOverlay.js';

export function usePreviewSource(url, snapshot) {
  const route = useMemo(() => {
    const path = overlayPath(url, location.origin);
    return path ? resolveRoute(path) : null;
  }, [url]);
  const source = useOverlay(route);
  if (!url) return {state:snapshot};
  return route ? source : {invalid:true, error:copy.invalidLink};
}

export function OverlayFrame({source, trial, theme, editor}) {
  return <div className="inline-overlay-preview" role="group" aria-label={copy.label}>
    <CloudOverlayView embedded editor={editor && {...editor,liveState:source.state}} state={simulatedOverlay(source.state,trial)} error={source.error} draft={theme}/>
  </div>;
}

export function OverlayPreview({url, snapshot}) {
  const source = usePreviewSource(url, snapshot);
  return <OverlayFrame source={source}/>;
}
