import {catalog} from '../../../shared/overlay/catalog.js';
import copy from '../../../resourceProvider/overlay/OverlayView.js';

export function Caption({event}) {
  const {viewer,kind,quantity,added,reps}=event;
  if(kind==='set') return <div className="dream-caption"><strong>{copy.setCelebration}</strong>
    <span>{reps ? copy.setReps(reps):copy.setPreview}</span></div>;
  const label={gift:copy.gifted(quantity),sub:copy.subscribed,resub:copy.resubscribed,bits:quantity+' Bits',
    donation:'tipped '+quantity+(event.currency?' '+event.currency:'')};
  return <div className="dream-caption">
    {viewer && <bdi>{viewer}</bdi>}<span>{label[kind]??catalog.triggers[kind]?.title}</span>
    {added>0 && <strong>{copy.supportAlert(null,added)}</strong>}
    {added<0 && <strong>{copy.sessionRemoved(-added)}</strong>}
  </div>;
}
