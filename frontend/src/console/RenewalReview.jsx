import {useRef, useState} from 'react';
import {request} from '../../../static/cloud/api.js';
import {reviewKey} from './notifications.js';

const sources = {badge:'Chat badge',csv:'Twitch report',both:'Chat badge and report'};

function RenewalRow({item,amount,busy,unavailable,onViewer,submit,timezone}) {
  const [editing,setEditing] = useState(false);
  const {viewer_ref,months,prior,observed,waiting} = item;
  const observedAt = new Date(observed*1000).toLocaleString('en-US',{
    timeZone:timezone,month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short',
  });
  const decide = (decision,created=null)=>submit('review',{
    viewer_ref,months,decision,created,amount:decision==='confirm' ? amount : null,
  });
  return <div className="renewal-row" tabIndex={-1} data-review={reviewKey(item)}>
    <div className="subscription-flag">
      <button type="button" className="btn btn-text" onClick={()=>onViewer(item)}>{item.viewer}</button>
      <div><strong>{prior} to {months} months</strong> · {sources[item.source]}
        <div className="ef-caption">Seen {observedAt}</div>
      </div>
      <div className="renewal-actions">
        {waiting ? <span>Waiting for Twitch · Refresh in 2 min</span> :
          <button type="button" className="btn btn-secondary" disabled={busy || unavailable || !amount}
            aria-expanded={editing} onClick={()=>setEditing(!editing)}>{editing?'Cancel':'Review'}</button>}
        <button type="button" disabled={busy} className="btn btn-text" onClick={()=>decide('dismiss')}>Dismiss</button>
      </div>
    </div>
    {editing && <form className="renewal-confirm" onSubmit={event=>{
      event.preventDefault();
      const time = new Date(event.currentTarget.elements.when.value).getTime();
      if (Number.isFinite(time)) decide('confirm',Math.floor(time/1000));
    }}>
      <p>Check the renewal in Twitch first. Gifts and multi-month plans can also increase tenure.</p>
      <label>Verified renewal time ({Intl.DateTimeFormat().resolvedOptions().timeZone})
        <input type="datetime-local" name="when" className="control" required/>
      </label>
      <p>Use the current +{amount} rate for one renewal in Activity and the leaderboard only. Owed stays unchanged.</p>
      <button className="btn btn-primary" disabled={busy || unavailable}>Confirm +{amount} for {item.viewer}</button>
    </form>}
  </div>;
}

export function RenewalReview({access,badgeStatus,review,setReview,onViewer,refresh,timezone,unavailable}) {
  const [status,setStatus] = useState(badgeStatus);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [error,setError] = useState('');
  const file = useRef(null);
  const enabled = status!=='off';
  async function submit(action,payload) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    setError('');
    try {
      if (action==='import') {
        if (payload.size>2000000) throw new Error('Choose a CSV up to 2 MB.');
        payload = {csv:await payload.text()};
      }
      const data = await request('/api/studio/renewals/'+action,payload,access.csrf,{timeout:20000});
      window.dispatchEvent(new Event('exerfries:review'));
      if (data.review) setReview(data.review);
      if (data.summary) {
        const {baseline,unchanged,excluded,unmatched,pending} = data.summary;
        setMessage([baseline+' new baselines',unchanged+' already known',pending+' increases',
          excluded+' excluded',unmatched+' unmatched'].join(' · '));
      } else if (data.badge_status) {
        setStatus(data.badge_status);
        if (data.badge_status!=='off') setMessage('Refresh Activity to check the connection.');
      } else if (payload.decision==='confirm') {
        refresh();
      } else setMessage('Dismissed. No credit added.');
    } catch (failure) {
      setError(failure.message || 'Unable to check renewals. Try again.');
    } finally {setBusy(false);}
  }
  return <div className="renewal-tools">
    <div className="renewal-option">
      <div><strong>Chat badge checks</strong> · {status}
        <p className="ef-caption">Compare subscriber months when viewers chat. No messages saved or sent by this check.</p>
      </div>
      <div className="renewal-actions">
        {!access.authorized && <a className="btn btn-secondary" href="/auth/twitch?badges=1">Authorize chat reading</a>}
        {(enabled || access.authorized) && <button type="button" disabled={busy || (!enabled && unavailable)}
          className="btn btn-secondary" onClick={()=>submit('badges',{enabled:!enabled})}>
          {enabled?'Turn off':'Enable badge checks'}</button>}
      </div>
    </div>
    <div className="renewal-option">
      <div><strong>Subscriber report</strong>
        <p className="ef-caption">Use a fresh Twitch CSV. The first known month sets a baseline. Gifts and trials are excluded.</p>
      </div>
      <input type="file" hidden ref={file} accept=".csv,text/csv" aria-label="Twitch subscriber CSV"
        onChange={e=>{const csv=e.target.files[0]; e.target.value=''; if(csv) submit('import',csv);}}/>
      <button type="button" className="btn btn-secondary" disabled={busy || unavailable}
        onClick={()=>file.current.click()}>Import Twitch report</button>
    </div>
    <div role="status">{busy?'Checking…':message}</div>
    {error && <p role="alert">{error}</p>}
    {review.items.length>0 && <>
      <strong>Needs review · {review.items.length}</strong>
      {!review.amount && <p>Batch rules require manual reconciliation. Single credits are disabled.</p>}
      {review.items.map(item=><RenewalRow key={item.viewer_ref+':'+item.months}
        {...{item,busy,unavailable,onViewer,submit,timezone}} amount={review.amount}/>)}
    </>}
  </div>;
}
