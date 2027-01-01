import copy from '../../resourceProvider/overlay/SupporterLeaderboard.js';
import {supportIconPath} from '../../../../static/control/js/state.js';

const supportIcons = {sub:'subs', resub:'subs', gift:'gift_subs', bits:'bits', donation:'donation'};

export function SupportDetail({support}) {
  const label = copy.supportLabel(support);
  if (!label) return null;
  return <small className="broadcast-support-detail">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d={supportIconPath(supportIcons[support.kind])}/></svg>
    {label}
  </small>;
}
