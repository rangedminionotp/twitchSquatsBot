import {useState} from 'react';
import {reviewKey} from '../../navigation/notifications/notifications.js';

const sources = {badge:'Chat badge',csv:'Twitch report',both:'Chat badge and report'};

export function RenewalRow({item,amount,busy,unavailable,onViewer,submit,timezone}) {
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
