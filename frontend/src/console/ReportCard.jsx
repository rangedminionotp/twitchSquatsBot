import {useEffect, useRef, useState} from 'react';
import {mascot} from '../../../static/cloud/mascot.js';
import {completedLabel} from './wrappedReport.js';
import {Icon} from './HistoryIcon.jsx';

function CopyImage({blob}) {
  const [feedback, setFeedback] = useState('');
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(''), feedback==='copied' ? 2000 : 5000);
    return () => clearTimeout(timer);
  }, [feedback]);

  async function copy() {
    try {
      await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
      setFeedback('copied');
    } catch {
      setFeedback('failed');
    }
  }
  const copied = feedback==='copied';
  return <>
    <button type="button" className="btn btn-secondary recap-copy" onClick={copy} aria-live="polite">
      <Icon name={copied?'check':'copy'}/>{copied?'Copied!':'Copy image'}
    </button>
    {feedback==='failed' && <span role="alert">Can’t copy here. Use Download PNG instead.</span>}
  </>;
}

export function ReportCard({report, login, drawCard, label, filename, wordmark = false, copyImage = false}) {
  const canvas = useRef(null);
  const [png, setPng] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    let url;
    setPng(null);
    setFailed(false);
    const cat = new Image();
    cat.src = mascot.lift.cheer;
    const logo = wordmark ? new Image() : null;
    if (logo) logo.src = '/assets/exerfries-wordmark-a97ee9513f.webp';
    Promise.all([cat.decode(), logo?.decode().catch(()=>null), document.fonts.load('700 52px "DM Sans"').catch(()=>[])])
      .then(() => {
        if (cancelled) return;
        drawCard(canvas.current, report, login, cat, logo?.naturalWidth ? logo : null);
        canvas.current.toBlob(blob => {
          if (cancelled) return;
          if (!blob) return setFailed(true);
          url = URL.createObjectURL(blob);
          setPng({url,blob});
        }, 'image/png');
      }).catch(() => { if (!cancelled) setFailed(true); });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [report,login,drawCard,wordmark]);

  const download = png && <a className="btn btn-primary wrapped-download" href={png.url} download={filename}>
    <svg aria-hidden="true" width="19" height="19" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 2v10m-4-4 4 4 4-4M3 13v4h14v-4"/>
    </svg>
    Download PNG
  </a>;
  return <>
    <canvas width="1200" height="636" ref={canvas} role="img" hidden={failed} style={{visibility:png?'visible':'hidden'}}
      aria-label={label}/>
    {failed ? <p role="alert">Could not draw the card. {completedLabel(report.completed)}</p>
      : !png ? <p role="status">Preparing PNG…</p>
      : copyImage ? <div className="recap-actions">{download}<CopyImage key={png.url} blob={png.blob}/></div>
      : download}
  </>;
}
