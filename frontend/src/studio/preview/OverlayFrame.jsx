import {CloudOverlayView} from '../../overlay/cloud/CloudOverlayView.jsx';
import copy from '../../resourceProvider/overlay/OverlayPreview.js';
import {simulatedOverlay} from '../../shared/overlay/overlayDesign.js';

export function OverlayFrame({source, trial, theme, editor}) {
  return <div className="inline-overlay-preview" role="group" aria-label={copy.label}>
    <CloudOverlayView embedded editor={editor && {...editor,liveState:source.state}} state={simulatedOverlay(source.state,trial)} error={source.error} draft={theme}/>
  </div>;
}
