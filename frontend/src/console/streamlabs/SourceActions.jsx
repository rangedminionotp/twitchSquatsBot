import {useEffect, useId, useRef, useState} from 'react';
import {cloudLinks} from '../../shared/navigation/navigation.js';
import copy from '../../resourceProvider/console/CloudConsole.js';

export function SourceActions({camera = false, url, legacy, busy, mutate}) {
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
