import {useEffect, useState} from 'react';
import {CircleCheck, CircleAlert, CloudOff, Pencil, RefreshCw} from 'lucide-react';
import {overlayStatus} from './verifyOverlay.js';
import copy from '../../resourceProvider/overlay/OverlayPreview.js';

const icons = {
  synced:CircleCheck, draft:Pencil, unlinked:CloudOff, unverified:CloudOff,
  invalid:CircleAlert, mismatch:CircleAlert, reconnecting:RefreshCw, checking:RefreshCw, saving:RefreshCw,
};

export function OverlaySyncStatus({snapshot, source, dirty, saving}) {
  const [stale,setStale] = useState(false);
  const [delayed,setDelayed] = useState(false);
  useEffect(()=>{
    setStale(false);
    // Live control normally refreshes every 2.5 seconds.
    const timer = setTimeout(()=>setStale(true),12000);
    return ()=>clearTimeout(timer);
  },[snapshot]);
  const status = overlayStatus(snapshot,source,{dirty,saving,stale,delayed});
  const pending = status==='checking' && !!source.state;
  useEffect(()=>{
    // Let the slower feed catch up before flagging a discrepancy.
    if (pending) {
      const timer = setTimeout(()=>setDelayed(true),6000);
      return ()=>clearTimeout(timer);
    }
    if (status!=='mismatch') setDelayed(false);
  },[pending,status]);
  const Icon = icons[status];
  const [label,hint] = copy.sync[status];
  return <span className="design-sync" data-status={status} role="status" title={hint} aria-atomic="true">
    <Icon size={15} aria-hidden="true"/>{label}
  </span>;
}
