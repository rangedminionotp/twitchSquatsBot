import {useEffect} from 'react';
import {OverlayPreview} from '../../../studio/preview/OverlayPreview.jsx';

export function QuickOverlay({snapshot, setPreviewing, navigate, onCopy, copyStatus}) {
  const url = snapshot.overlay_link.url;
  useEffect(()=>{
    if (url) return;
    setPreviewing(true);
    return ()=>setPreviewing(false);
  },[url,setPreviewing]);
  return <>
    <OverlayPreview url={url} snapshot={snapshot.overlay_preview}/>
    <div className="setup-actions">
      <button className="setup-more" onClick={()=>navigate('integrations')}>Customize ↗</button>
      {url ? <button className="btn btn-primary" onClick={()=>onCopy(true)}>Copy overlay URL</button>
        : <span className="hint">Manage this legacy link in Streamlabs setup.</span>}
    </div>
    {copyStatus && <p role="status" className="hint">{copyStatus}</p>}
  </>;
}
