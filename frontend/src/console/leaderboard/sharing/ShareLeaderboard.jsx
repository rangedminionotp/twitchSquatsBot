import {useRef, useState} from 'react';
import {HistoryIcon as Icon} from '../../shared/reports/HistoryIcon.jsx';
import {rankingQuery} from '../../shared/reports/historyQuery.js';
import {CopyLink} from './CopyLink.jsx';

export function ShareLeaderboard({manage,period,metric}) {
  const dialog = useRef(null);
  const [path,setPath] = useState(null);
  const [activity,setActivity] = useState(false);
  const [busy,setBusy] = useState(false);
  const [confirm,setConfirm] = useState(false);
  const [notice,setNotice] = useState('');
  const [failed,setFailed] = useState(false);
  // Share the selected board, never a viewer lookup or the dashboard URL.
  const url = path && location.origin+path+rankingQuery({period,metric:metric==='activity' && !activity ? 'added' : metric});

  async function update(action) {
    setBusy(true);
    setFailed(false);
    setConfirm(false);
    setNotice('');
    try {
      const result = await manage(action);
      setPath(result.path);
      setActivity(result.activity===true);
      if (action==='disable') setNotice('Link disabled. Previous copies will no longer work.');
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button type="button" className="btn btn-secondary ranking-share" aria-haspopup="dialog"
      disabled={busy} onClick={()=>{setPath(null);dialog.current.showModal();update('status');}}>
      <Icon name="share"/>Share leaderboard
    </button>
    <dialog ref={dialog} className="board-share-dialog" aria-labelledby="share-board-title">
      <header>
        <h2 id="share-board-title"><Icon name="link"/>{confirm ? 'Disable link?' : 'Share leaderboard'}</h2>
        <button type="button" className="close-share" aria-label="Close" onClick={()=>dialog.current.close()}>
          <Icon name="close"/>
        </button>
      </header>
      {busy && !path ? <p role="status">Loading…</p> : failed ? <>
        <p role="alert">Couldn’t confirm sharing status. Check again to see whether the link is active.</p>
        <button type="button" className="btn btn-secondary" onClick={()=>update('status')}>Retry</button>
      </> : confirm ? <>
        <p>Everyone with this link will lose access. To share again, you’ll need to create a new link.</p>
        <footer>
          <button type="button" autoFocus className="btn btn-secondary" onClick={()=>setConfirm(false)}>Cancel</button>
          <button type="button" className="btn stop-sharing" onClick={()=>update('disable')}>Disable link</button>
        </footer>
      </> : <>
        {url && <div className="board-access">
          <strong>Anyone with the link</strong><span>View only</span>
        </div>}
        <p>{url ? 'Viewers' : 'Anyone with the link'} can see your channel name, avatar and current squats owed, plus supporter names, avatars, ranks, subscription months and contributions by category on both boards for any date range. Tip amounts stay private.</p>
        {url && <label className="board-activity-access">
          <input type="checkbox" checked={activity} aria-disabled={busy}
            onChange={()=>!busy && update(activity ? 'disable_activity' : 'enable_activity')}/>
          <span><strong>Share Activity</strong>Show event times, viewer contributions and your sets for all dates.
            {busy && <span role="status"> Updating…</span>}</span>
        </label>}
        {url && <CopyLink key={url} url={url}/>}
        <p className="board-privacy"><Icon name="lock"/>Your dashboard, private adjustments and messages stay private.</p>
        {url ? <footer>
          <a href={url} target="_blank" rel="noopener noreferrer">Preview leaderboard <Icon name="external"/></a>
          <button type="button" className="stop-sharing" disabled={busy} onClick={()=>setConfirm(true)}>Disable link</button>
        </footer> : <button type="button" className="btn btn-primary" onClick={()=>update('create')}>Create public link</button>}
      </>}
      {notice && <p role="status">{notice}</p>}
    </dialog>
  </>;
}
