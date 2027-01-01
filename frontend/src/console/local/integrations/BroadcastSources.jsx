import copy from '../../../resourceProvider/console/BroadcastSources.js';
import {useState} from 'react';
import {broadcastSources, consoleLinks} from '../../../shared/navigation/navigation.js';
import {cameraFeedUrl} from '../../../../../static/capture/feed-peer.js';

export function BroadcastSources() {
  const [notice, setNotice] = useState('');
  const [manualUrl, setManualUrl] = useState('');

  async function copyUrl(label, path) {
    let url = new URL(path, location.origin).href;
    if (path === '/camera-feed') {
      if (!['localhost', '127.0.0.1'].includes(location.hostname)) {
        setNotice(copy.localOriginError);
        return;
      }
      try { url = cameraFeedUrl(); }
      catch { setNotice(copy.storageError); return; }
    }
    try {
      await navigator.clipboard.writeText(url);
      setNotice(copy.copySuccess(label));
      setManualUrl('');
    } catch {
      setNotice(copy.copyFallback(label));
      setManualUrl(url);
    }
  }

  return <section className="card broadcast-sources">
    <h2>{copy.title}</h2>
    <p>{copy.description}</p>
    <p>{copy.cameraHintStart}<a href={consoleLinks.camera} target="_blank" rel="noopener">{copy.cameraLink}</a>{copy.cameraHintEnd}</p>
    <ul>{broadcastSources.map(([label, path, size]) => <li key={path}>
      <strong>{label}</strong><span>{size}</span>
      <button type="button" className="btn btn-secondary" aria-label={copy.copyButtonLabel(label)} onClick={() => copyUrl(label, path)}>{copy.copyButton}</button>
    </li>)}</ul>
    <p role="status">{notice}</p>
    {manualUrl && <input className="control" readOnly aria-label={copy.urlFieldLabel} value={manualUrl} onFocus={event => event.target.select()}/>}
  </section>;
}
