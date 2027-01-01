import {useId, useState} from 'react';
import {SupporterAvatar} from '../../../shared/avatars/SupporterAvatar.jsx';
import {HistoryIcon as Icon} from '../../shared/reports/HistoryIcon.jsx';
import {signedCount} from '../../shared/reports/wrappedReport.js';
import {contributionLabel} from '../../shared/reports/contributionLabel.js';
import {Crown} from './Crown.jsx';

export function RankingRow({person,metric,gain,onView,onDiscover}) {
  const [open,setOpen] = useState(false);
  const id = useId();
  const feeders = metric==='forgiven';
  const details = !onView && person.breakdown?.length > 0;
  const Entry = onView || details ? 'button' : 'div';
  /** @type {import('react').ButtonHTMLAttributes<HTMLButtonElement>} */
  const action = onView ? {type:'button',onClick:()=>onView(person),title:'View activity for '+person.viewer}
    : details ? {type:'button','aria-expanded':open,'aria-controls':id,
      onClick:()=>{
        if (!open) onDiscover?.();
        setOpen(value=>!value);
      }} : {};
  return <li className={gain ? 'ranking-gain' : undefined} value={person.rank}>
    <Entry className="ranking-entry" data-place={person.rank} {...action}>
      <span className="ranking-number">{person.rank===1 && <Crown/>}{person.rank}</span>
      <span className="ranking-person"><SupporterAvatar person={person}/><span>{person.viewer}</span></span>
      <b>{gain && <small>{feeders?'Forgave':'Added'} {gain}</small>}
        {signedCount(person[metric],feeders)}</b>
    </Entry>
    {details && <div className="ranking-breakdown" id={id} aria-hidden={!open}>
      <div>
        <div className="breakdown-head"><span>Contribution</span><span>Squats {metric}</span></div>
        <dl>{person.breakdown.map(group=>{
          const {icon,text} = contributionLabel(group);
          return <div key={group.kind}>
            <dt><Icon name={icon}/><span>{text}</span>
              {group.bonus>0 && <span className="event-bonus">Includes {signedCount(group.bonus)} bonus</span>}
            </dt>
            <dd>{signedCount(group.squats,feeders)}</dd>
          </div>;
        })}</dl>
      </div>
    </div>}
  </li>;
}
