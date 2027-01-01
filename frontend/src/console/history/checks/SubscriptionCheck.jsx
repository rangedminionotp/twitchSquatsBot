import {useEffect, useRef, useState} from 'react';
import {reviewKey} from '../../navigation/notifications/notifications.js';
import {RenewalReview} from './RenewalReview.jsx';
import {stamp} from '../feed/formatTime.js';

const issues = {
  missing: 'New membership or tier change without a matching record',
  duplicate: 'Possible duplicate credit within 24 hours',
  unconfirmed: 'Credited viewer missing from the current Twitch list',
};

export function SubscriptionCheck({check,timezone,onViewer,renewalAccess,refresh}) {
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
