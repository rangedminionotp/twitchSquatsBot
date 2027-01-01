import {useEffect, useRef, useState} from 'react';
import {HistoryIcon as Icon} from '../../shared/reports/HistoryIcon.jsx';

export function CopyLink({url}) {
  const field = useRef(null);
  const reset = useRef(null);
  const [feedback,setFeedback] = useState('');
  const copied = feedback==='copied';
  useEffect(()=>()=>clearTimeout(reset.current),[]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      if (!field.current) return;
      clearTimeout(reset.current);
      setFeedback('copied');
      reset.current = setTimeout(()=>setFeedback(''),2000);
    } catch {
      clearTimeout(reset.current);
      field.current?.select();
      setFeedback('manual');
    }
  }

  return <>
    <div className="board-copy">
      <input className="control" aria-label="Public leaderboard link" readOnly value={url} ref={field}
        onFocus={event=>event.target.select()}/>
      <button type="button" className="btn btn-primary" onClick={copy} aria-live="polite">
        <Icon name={copied ? 'check' : 'copy'}/>{copied ? 'Copied!' : 'Copy link'}
      </button>
    </div>
    {feedback==='manual' && <p role="alert">Copy the selected link manually.</p>}
  </>;
}
