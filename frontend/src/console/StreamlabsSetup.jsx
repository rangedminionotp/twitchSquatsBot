import {useEffect, useId, useRef, useState} from 'react';
import {Play, Check} from 'lucide-react';
import {previewClips, daydreamMs} from '../overlay/daydream.js';
import {cloudLinks} from '../navigation.js';
import copy from '../resourceProvider/CloudConsole.js';
import {OverlayEditor} from './OverlayEditor.jsx';
import {OverlayPreview} from './OverlayPreview.jsx';
import {AutoCount} from './AutoCount.jsx';

function SourceActions({camera = false, url, legacy, busy, mutate}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [visible, setVisible] = useState(false);
  const [feedback, setFeedback] = useState('');
  const menu = useRef(null);
  const trigger = useRef(null);
  const timer = useRef(null);
  const menuId = useId();
  const copyLabel = camera ? copy.cameraFeedCopy : copy.copyLinkButton;

  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!menuOpen && !visible) return;
    function dismiss(event) {
      if (!menu.current?.contains(event.target)) setMenuOpen(false);
    }
    function hide() {
      setMenuOpen(false);
      setVisible(false);
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('visibilitychange', hide);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [menuOpen, visible]);

  async function copyUrl() {
    try {
      await navigator.clipboard.writeText(url);
      setVisible(false);
      setFeedback('copied');
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setFeedback(''), 2000);
    } catch {
      clearTimeout(timer.current);
      setFeedback('failed');
    }
  }

  function closeMenu() {
    setMenuOpen(false);
    trigger.current.focus();
  }

  function reset() {
    closeMenu();
    if (!confirm(camera ? copy.cameraFeedConfirm : copy.resetOverlayConfirmation)) return;
    setVisible(false);
    setFeedback('');
    void mutate(camera ? '/api/camera-feed/reset' : '/api/overlay/rotate', {});
  }

  return <>
    <div className="source-actions">
      {camera && <a className="btn btn-text" href={cloudLinks.camera} target="_blank" rel="noopener noreferrer">{copy.openCamera}</a>}
      {url ? <button type="button" className="btn btn-secondary"
        onClick={copyUrl} aria-live="polite">{feedback === 'copied' ? copy.copied : copyLabel}</button>
        : !legacy && <button type="button" className={camera ? 'btn btn-secondary' : 'btn btn-primary'} disabled={busy}
            onClick={() => mutate(camera ? '/api/camera-feed/link' : '/api/overlay/rotate', {})}>
            {camera ? copy.cameraFeedCreate : copy.generateLinkButton}
          </button>}
      {(url || legacy) && <div className="source-options" ref={menu}
        onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false); }}
        onKeyDown={event => { if (event.key === 'Escape') closeMenu(); }}>
        <button className="btn btn-text" type="button" ref={trigger} aria-label={camera ? copy.cameraMenu : copy.overlayMenu}
          aria-expanded={menuOpen} aria-controls={menuId} onClick={() => setMenuOpen(!menuOpen)}>⋯</button>
        <div className="source-menu" id={menuId} hidden={!menuOpen}>
          {url && <button type="button" className="btn btn-text" onClick={() => {
            closeMenu();
            setFeedback('');
            setVisible(!visible);
          }}>{visible ? copy.hideUrl : copy.showUrl}</button>}
          <button type="button" className="btn btn-text" disabled={busy} onClick={reset}>{copy.resetLinkButton}</button>
        </div>
      </div>}
    </div>
    {legacy && <p className="hint source-note">{copy.legacyOverlayHelp}</p>}
    {feedback === 'failed' && !visible && <p className="hint source-note" role="status">{copy.copyFallback}</p>}
    {visible && <div className="source-url" onKeyDown={event => {
      if (event.key === 'Escape') { setVisible(false); trigger.current.focus(); }
    }}>
      <input className="control" readOnly autoFocus aria-label={camera ? copy.cameraFeedLabel : copy.overlayUrlLabel}
        value={url} onFocus={event => event.target.select()}/>
      <button className="btn btn-text" type="button" onClick={() => {
        setVisible(false);
        trigger.current.focus();
      }}>{copy.hideUrl}</button>
    </div>}
  </>;
}

function AnimationSender({busy, mutate}) {
  const [sent, setSent] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(()=>{
    if (!sent) return;
    const timer = setTimeout(()=>setSent(null),previewClips[sent] ? daydreamMs : 2000);
    return ()=>clearTimeout(timer);
  },[sent]);

  async function send(animation) {
    setFailed(false);
    const result = await mutate('/api/overlay/preview', {animation});
    if (result?.queued) setSent(animation);
    else setFailed(true);
  }

  function button([kind,label]) {
    const Icon = sent===kind ? Check : Play;
    return <button className="btn btn-secondary" type="button" key={kind}
      disabled={busy || !!sent} onClick={()=>send(kind)}>
      <Icon size={16} aria-hidden="true"/>{label}
      {kind==='stretcher' && <small>{copy.animationGift}</small>}
    </button>;
  }

  return <details className="cat-animations">
    <summary>{copy.animationSendTitle}</summary>
    <p className="hint">{copy.animationPreviewHelp}</p>
    <div role="group" aria-label={copy.animationSubs}>
      {Object.entries(previewClips).map(button)}
    </div>
    <div role="group" aria-label={copy.animationReactions}>
      {Object.entries(copy.animationPreviews).map(button)}
      <span className="hint" role="status">{failed ? copy.animationPreviewFailed :
        sent && copy.animationPreviewSent(previewClips[sent] ?? copy.animationPreviews[sent])}</span>
    </div>
  </details>;
}

export function StreamlabsSetup({snapshot, busy, mutate, error}) {
  const {url, legacy} = snapshot.overlay_link ?? {};

  return <main className="workspace stack streamlabs-setup">
    <header>
      <h1>{copy.integrationTitle}</h1>
      <p>{copy.integrationDescription}</p>
    </header>
    <section className="card overlay-source" aria-labelledby="squat-overlay-title">
      <div className="source-row">
        <h2 id="squat-overlay-title">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11V3l5 3a13 13 0 0 1 8 0l5-3v8c3 13-21 13-18 0Z"/><path d="M8 11v1m8-1v1m-5 3 1 1 1-1"/></svg>
          {copy.overlayTitle}
        </h2>
        <SourceActions key={url} url={url} legacy={legacy} busy={busy} mutate={mutate}/>
      </div>
      {snapshot.studio ? <OverlayEditor {...{url,snapshot,busy,mutate}}/>
        : <OverlayPreview url={url} snapshot={snapshot.overlay_preview}/>}
      {(url || legacy) && <AnimationSender key={url} busy={busy} mutate={mutate}/>}
    </section>
    {snapshot.desktop && <AutoCount {...{snapshot,busy,mutate}}/>}
    <section className="card source-row camera-source" aria-labelledby="camera-feed-title">
      <div>
        <h2 id="camera-feed-title">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="5" width="14" height="14" rx="3"/><path d="m16 10 6-4v12l-6-4"/></svg>
          {copy.cameraFeedTitle} <span>{copy.optional}</span>
        </h2>
        <p>{copy.cameraFeedHelp}</p>
      </div>
      <SourceActions key={snapshot.camera_feed_url} camera url={snapshot.camera_feed_url} busy={busy} mutate={mutate}/>
    </section>
    {error && <p role="alert">{error}</p>}
  </main>;
}
