import {useEffect, useId, useRef, useState} from 'react';
import {cloudLinks} from '../navigation.js';
import copy from '../resourceProvider/CloudConsole.js';
import {OverlayPreview} from './OverlayPreview.jsx';
import {AutoCount, ChatSetup, Membership, SyncCheck, ThemeEditor} from './StudioTools.jsx';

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
      {url ? <button type="button" className={camera ? 'btn btn-secondary' : 'btn btn-primary'}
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

export function StreamlabsSetup({snapshot, busy, mutate, error}) {
  const {url, legacy} = snapshot.overlay_link ?? {};
  const [preview, setPreview] = useState(null);
  const [sent, setSent] = useState(false);
  const [draft, setDraft] = useState(null);

  async function previewAnimation(animation) {
    // Linked sources receive the same preview event as Streamlabs. Don't replay it locally.
    if (!url) setPreview({id:crypto.randomUUID(), animation});
    setSent(false);
    if (url || legacy) {
      const result = await mutate('/api/overlay/preview', {animation});
      setSent(result?.queued === true);
    }
  }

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
      <OverlayPreview url={url} snapshot={snapshot.overlay_preview} preview={preview} theme={draft}/>
      {url && snapshot.studio && <SyncCheck uid={snapshot.user.id}/>}
      {snapshot.studio && <ThemeEditor {...{snapshot,busy,mutate,draft,setDraft}}/>}
      <details className="cat-animations">
        <summary>{copy.catAnimations}</summary>
        <div>
          <label htmlFor="overlay-animation">{copy.animationLabel}</label>
          <select className="control" id="overlay-animation" value={snapshot.overlay_animation ?? 'both'} disabled={busy}
            onChange={event => void mutate('/api/overlay/animation', {animation:event.target.value})}>
            {Object.entries(copy.animationOptions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          {Object.entries(copy.animationPreviews).map(([kind, label]) =>
            <button className="btn btn-secondary" type="button" key={kind} disabled={busy}
              onClick={() => previewAnimation(kind)}>{label}</button>)}
        </div>
        {(url || legacy) && <p className="hint" role="status">{sent ? copy.animationPreviewSent : copy.animationPreviewHelp}</p>}
      </details>
    </section>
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
    {snapshot.desktop && <AutoCount {...{snapshot,busy,mutate}}/>}
    {snapshot.studio && <ChatSetup {...{snapshot,busy,mutate}}/>}
    <section className="card studio-line"><strong>Streamlabs tips</strong>
      <a href="/account?from=integrations#donations">Manage donations</a></section>
    {snapshot.plan && <Membership {...{snapshot,busy,mutate}}/>}
    {error && <p role="alert">{error}</p>}
  </main>;
}
