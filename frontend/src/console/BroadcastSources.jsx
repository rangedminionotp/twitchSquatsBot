import {useState} from 'react';
import {broadcastSources, consoleLinks} from '../navigation.js';
import {cameraFeedUrl} from '../../../static/capture/feed-peer.js';

export function BroadcastSources() {
  const [notice, setNotice] = useState('');
  const [manualUrl, setManualUrl] = useState('');

  async function copy(label, path) {
    let url = new URL(path, location.origin).href;
    if (path === '/camera-feed') {
      if (!['localhost', '127.0.0.1'].includes(location.hostname)) {
        setNotice('Open the control panel on localhost to copy the Camera URL.');
        return;
      }
      try { url = cameraFeedUrl(); }
      catch { setNotice('Allow local browser storage to create a Camera URL.'); return; }
    }
    try {
      await navigator.clipboard.writeText(url);
      setNotice(`${label} URL copied.`);
      setManualUrl('');
    } catch {
      setNotice(`Copy the ${label} URL below.`);
      setManualUrl(url);
    }
  }

  return <section className="card broadcast-sources">
    <h2>Connect to Streamlabs / OBS</h2>
    <p>Add a Browser Source, paste its URL and enter the recommended size.</p>
    <p>For video, keep <a href={consoleLinks.camera} target="_blank" rel="noopener">Camera Monitor</a> open with the camera running.</p>
    <ul>{broadcastSources.map(([label, path, size]) => <li key={path}>
      <strong>{label}</strong><span>{size}</span>
      <button type="button" className="btn btn-secondary" aria-label={`Copy ${label} URL`} onClick={() => copy(label, path)}>Copy URL</button>
    </li>)}</ul>
    <p role="status">{notice}</p>
    {manualUrl && <input className="control" readOnly aria-label="Browser Source URL" value={manualUrl} onFocus={event => event.target.select()}/>}
  </section>;
}
