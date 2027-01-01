import {stamp} from '../feed/formatTime.js';
import {SubscriptionCheck} from './SubscriptionCheck.jsx';

export function ActivityCheck({audit,timezone,onViewer,renewalAccess,refresh}) {
  const {balance,legacy,unexplained,added_unknown,forgiven_unknown,missing_names} = audit;
  const mismatch = !audit.matches || balance?.matches===false;
  const gap = added_unknown+forgiven_unknown;
  return <>
  {audit.subscriptions && <SubscriptionCheck check={audit.subscriptions} {...{timezone,onViewer,renewalAccess,refresh}}/>}
  <details className="activity-check">
    <summary>Activity check <span data-alert={mismatch || gap>0}>
      {mismatch ? 'Review totals' : gap ? 'Unranked contributions' : 'View totals'}
    </span></summary>
    <div className="check-grid">
      <div>Added<strong>+{audit.added}</strong>{audit.added_ranked} ranked · {added_unknown} unranked</div>
      <div>Forgiven<strong>{audit.forgiven ? '−'+audit.forgiven : '0'}</strong>
        {audit.forgiven_ranked} ranked · {forgiven_unknown} unranked</div>
      <div>Completed<strong>{audit.completed}</strong>{audit.matches ? 'Totals match' : 'Check totals'}</div>
    </div>
    <p>All pages in this period · Compared with Wrapped records and both rankings. Manual balance edits are excluded.</p>
    {audit.report_only>0 && <p>+{audit.report_only} in Activity and rankings only · Excluded from Wrapped and squats owed.</p>}
    {gap>0 && <p>Unranked squats count toward totals, but the viewer is unknown.</p>}
    {legacy>0 && <p>{legacy} older {legacy===1 ? 'event has' : 'events have'} no balance history.</p>}
    {missing_names>0 && <p>{missing_names} {missing_names===1 ? 'event has' : 'events have'} no viewer name.</p>}
    {unexplained>0 && <p>No reason was saved for {unexplained} zero-change {unexplained===1?'event.':'events.'}</p>}
    {balance && <p className="balance-check">Current balance · {balance.actual} owed
      {balance.matches && ' · Balance and lifetime count match'}
      {balance.expected!==balance.actual && ' · Expected '+balance.expected+' owed'}
      {balance.lifetime_actual!==balance.lifetime_expected &&
        ' · Lifetime reps '+balance.lifetime_actual+' (expected '+balance.lifetime_expected+')'}
      {balance.gaps>0 && ' · Inconsistent balance history'}
      {' · Tracking since '+stamp(balance.since,timezone)}</p>}
  </details>
  </>;
}
