import {usePreviewSource} from './usePreviewSource.js';
import {OverlayFrame} from './OverlayFrame.jsx';

export function OverlayPreview({url, snapshot}) {
  const source = usePreviewSource(url, snapshot);
  return <OverlayFrame source={source}/>;
}
