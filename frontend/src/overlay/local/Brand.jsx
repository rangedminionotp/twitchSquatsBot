import copy from '../../resourceProvider/overlay/OverlayView.js';

export function Brand() {
  return <div className="brand-mark"><span className="mark"><svg className="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M3 12h4l3-8 4 16 3-8h4"/></svg></span><div><h1>{copy.squatCapture}</h1><div className="eyebrow">{copy.everyRepCounts}</div></div></div>;
}
