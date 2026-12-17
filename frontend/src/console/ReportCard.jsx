import {useEffect, useRef, useState} from 'react';
import {mascot} from '../../../static/cloud/mascot.js';
import {completedLabel} from './wrappedReport.js';

export function ReportCard({report, login, drawCard, label, filename, wordmark = false}) {
  const canvas = useRef(null);
  const [png, setPng] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    let url;
    setPng('');
    setFailed(false);
    const cat = new Image();
    cat.src = mascot.lift.cheer;
    const logo = wordmark ? new Image() : null;
    if (logo) logo.src = '/assets/exerfries-wordmark.png';
    Promise.all([cat.decode(), logo?.decode().catch(()=>null), document.fonts.load('700 52px "DM Sans"').catch(()=>[])])
      .then(() => {
        if (cancelled) return;
        drawCard(canvas.current, report, login, cat, logo?.naturalWidth ? logo : null);
        canvas.current.toBlob(blob => {
          if (cancelled) return;
          if (!blob) return setFailed(true);
          url = URL.createObjectURL(blob);
          setPng(url);
        }, 'image/png');
      }).catch(() => { if (!cancelled) setFailed(true); });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [report,login,drawCard,wordmark]);

  return <>
    <canvas width="1200" height="636" ref={canvas} role="img" hidden={failed} style={{visibility:png?'visible':'hidden'}}
      aria-label={label}/>
    {failed ? <p role="alert">Could not draw the card. {completedLabel(report.completed)}</p>
      : !png ? <p role="status">Preparing PNG…</p>
      : <a className="btn btn-primary wrapped-download" href={png} download={filename}>
        <svg aria-hidden="true" width="19" height="19" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M10 2v10m-4-4 4 4 4-4M3 13v4h14v-4"/>
        </svg>
        Download PNG
      </a>}
  </>;
}
