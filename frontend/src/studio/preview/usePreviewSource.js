import {useMemo} from 'react';
import {resolveRoute} from '../../shared/navigation/navigation.js';
import {useOverlay} from '../../overlay/feed/useOverlay.js';
import copy from '../../resourceProvider/overlay/OverlayPreview.js';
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
