import {activityReason} from './activityReason.js';
import {useEffect, useRef, useState} from 'react';
import {reviewKey} from './notifications.js';
import {RenewalReview} from './RenewalReview.jsx';

function stamp(seconds, timeZone) {
  return new Date(seconds*1000).toLocaleString('en-US', {
    timeZone, dateStyle:'medium', timeStyle:'medium',
  });
}

function origin(source) {
  if (source==='new_year_penalty') return 'Exerfries / System';
  if (source.startsWith('manual-')) return 'Manual';
  if (source.startsWith('channel.')) return 'Twitch';
  return {streamlabs:'Streamlabs', streamelements:'StreamElements'}[source] || 'Other';
}

export function EventDetails({item,timezone}) {
  const {before,after,occurred,base,rule,currency,tier} = item.details || {};
  const {bonus} = activityReason(item);
  const manual = item.source==='manual-adjustment' || item.details?.system;
  const units = rule && !currency && Math.floor(Number(item.quantity)/rule.unit);
  const formula = units>0 && base>0 && units*rule.reps===base;
  const explanation = item.amount===0 ? item.reason.split(' · Every ')[0] : item.reason;
  return <dl className="receipt-details">
    <div><dt>Source</dt><dd>{item.details?.report_only ? 'Subscription review · Manual' : origin(item.source)}{tier && ' · Tier '+Number(tier)/1000}
      {item.recovered && ' · Name restored'}</dd></div>
    {occurred!=null && <div><dt>{item.source.includes('redemption') ? 'Redeemed' : 'Twitch notification'}</dt>
      <dd>{stamp(occurred,timezone)}</dd></div>}
    {!manual && base!=null && item.amount!==0 && <>
      <div><dt>{base<0 ? 'Forgiven' : 'Base reward'}</dt>
        <dd>{formula && units+' × '+rule.reps+' = '}{Math.abs(base)}</dd></div>
      {item.amount>0 && <div><dt>Bonus</dt><dd>{bonus>0 ? '+'+bonus : '0'}</dd></div>}
    </>}
    <div><dt>Squats owed</dt><dd>{item.details?.report_only ? 'Unchanged' : before==null ? 'Not recorded' : before+' → '+after}</dd></div>
    {manual ? <div className="receipt-rule"><dt>Balance only</dt><dd>Excluded from rewards and rankings.</dd></div> :
      <div className="receipt-rule"><dt>{item.amount===0 ? 'Reason' : 'Rule at the time'}</dt>
        <dd>{explanation}</dd></div>}
  </dl>;
}

const issues = {
  missing: 'New membership or tier change without a matching record',
  duplicate: 'Possible duplicate credit within 24 hours',
  unconfirmed: 'Credited viewer missing from the current Twitch list',
};

function SubscriptionCheck({check,timezone,onViewer,renewalAccess,refresh}) {
  const {checked,failed,stale,count,findings} = check;
  const [review,setReview] = useState(check.review);
  const panel = useRef(null);
  useEffect(()=>{
    const target = new URLSearchParams(location.search).get('review');
    if (!target) return;
    const box = panel.current;
    box.open = true;
    const row = Array.from(box.querySelectorAll('[data-review]')).find(el=>el.dataset.review===target);
    const focus = row || box.querySelector('summary');
    focus.focus({preventScroll:true});
    focus.scrollIntoView({block:'center'});
  },[]);
  const total = count + (review?.items.length || 0);
  const failure = {
    permission: 'Check your Twitch subscription permissions in Live events.',
    limited: 'Twitch is limiting requests. We’ll retry automatically.',
    incomplete: 'Twitch returned fewer subscribers than expected. We’ll retry automatically.',
    cursor: 'Twitch did not finish paging through the list. We’ll retry automatically.',
    unstable: 'The Twitch subscriber count changed during the check. We’ll retry automatically.',
    duplicate: 'Twitch returned overlapping entries. We’ll retry automatically.',
    network: 'Could not reach Twitch. We’ll retry automatically.',
  }[check.error] || 'We’ll retry automatically.';
  const status = failed ? 'Check failed' : stale ? 'Check overdue' : !checked ? 'Checking…' :
    check.waiting ? 'Waiting for notices' : '';
  return <details className="activity-check subscription-check" ref={panel}>
    <summary>Twitch subscriptions <span data-alert={failed || stale || total>0}>
      {[status, total>0 && total+' to review'].filter(Boolean).join(' · ') || 'No flags'}
    </span></summary>
    {checked && <p>Last successful check · {stamp(checked,timezone)}</p>}
    {(failed || stale) && <p>Results may be out of date. {failure}</p>}
    <p>Twitch may skip automatic renewal notices. These checks never change squats owed.</p>
    {review && renewalAccess && <RenewalReview {...{review,setReview,onViewer,refresh,timezone}}
      access={renewalAccess} badgeStatus={check.badge_status} unavailable={!checked || failed || stale}/>}
    {count>0 && <p>Review the last 7 days against your Twitch subscriber report.
      {count>findings.length && ' Showing the latest '+findings.length+' flags.'}</p>}
    {findings.map((item,i)=><div className="subscription-flag" key={i} tabIndex={-1} data-review={reviewKey(item)}>
      <button type="button" className="btn btn-text" onClick={()=>onViewer(item)}
        aria-label={'View activity for '+item.viewer}>{item.viewer}</button>
      <span>{item.reason==='tenure'
        ? `Possible gap between months ${item.previous} and ${item.months}. Gifts or multi-month subs can explain this.`
        : issues[item.reason]}</span>
      <span className="ef-caption">{item.reason==='missing' ? 'First seen' : 'Recorded'} · {stamp(item.at,timezone)}</span>
    </div>)}
  </details>;
}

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
