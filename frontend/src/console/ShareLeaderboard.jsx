import {useRef, useState} from 'react';
import {Icon} from './HistoryIcon.jsx';
import {rankingQuery} from './historyQuery.js';

export function ShareLeaderboard({manage,period,metric}) {
  const dialog = useRef(null);
  const field = useRef(null);
  const [path,setPath] = useState(null);
  const [busy,setBusy] = useState(false);
  const [confirm,setConfirm] = useState(false);
  const [notice,setNotice] = useState('');
  const [failed,setFailed] = useState(false);
  // Share the selected board, never a viewer lookup or the dashboard URL.
  const url = path && location.origin+path+rankingQuery({period,metric});

  async function update(action) {
    setBusy(true);
    setFailed(false);
    setConfirm(false);
    setNotice('');
    try {
      const result = await manage(action);
      setPath(result.path);
      if (action==='disable') setNotice('Link disabled. Previous copies will no longer work.');
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setNotice('Link copied!');
    } catch {
      field.current?.select();
      setNotice('Select and copy the link above.');
    }
  }

  return <>
    <button type="button" className="btn btn-secondary ranking-share" aria-haspopup="dialog"
      disabled={busy} onClick={()=>{dialog.current.showModal();update('status');}}>
      <Icon name="share"/>Share
    </button>
    <dialog ref={dialog} className="board-share-dialog" aria-labelledby="share-board-title">
      <header>
        <h2 id="share-board-title">Share leaderboard</h2>
        <button type="button" className="close-share" aria-label="Close" onClick={()=>dialog.current.close()}>
          <Icon name="close"/>
        </button>
      </header>
      <p>Anyone with the link can see names, avatars, ranks and squat totals on both leaderboards for any period. Your dashboard and activity history stay private.</p>
      {busy ? <p role="status">Loading…</p> : failed ? <>
        <p role="alert">Couldn’t check sharing status.</p>
        <button type="button" className="btn btn-secondary" onClick={()=>update('status')}>Retry</button>
      </> : confirm ? <>
        <p>Disable this link for everyone? You’ll need to share a new link to give access again.</p>
        <footer>
          <button type="button" className="btn btn-secondary" onClick={()=>setConfirm(false)}>Cancel</button>
          <button type="button" className="btn stop-sharing" onClick={()=>update('disable')}>Disable link</button>
        </footer>
      </> : url ? <>
        <div className="board-copy">
          <input className="control" aria-label="Public leaderboard link" readOnly value={url} ref={field}
            onFocus={event=>event.target.select()}/>
          <button type="button" className="btn btn-primary" onClick={copy}>Copy link</button>
        </div>
        <footer>
          <a href={url} target="_blank" rel="noopener noreferrer" aria-label="Open leaderboard">Open leaderboard ↗</a>
          <button type="button" className="stop-sharing" onClick={()=>setConfirm(true)}>Disable link</button>
        </footer>
      </> : <button type="button" className="btn btn-primary" onClick={()=>update('create')}>Create public link</button>}
      {notice && <p role="status">{notice}</p>}
    </dialog>
  </>;
}
