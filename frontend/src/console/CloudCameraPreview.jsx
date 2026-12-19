import {useEffect, useRef, useState} from 'react';
import {ArrowUpRight, ChevronDown, Monitor, ScanLine, Square, Video} from 'lucide-react';
import {receiveCameraFeed} from '../../../static/capture/feed-peer.js';
import {cameraOptions, counterStatus, createCameraTest} from './cameraTest.js';
import copy from '../resourceProvider/ConsoleView.js';

function StudioFeed({url, onPlaying}) {
  const video = useRef(null);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    const element = video.current;
    const token = url ? new URL(url, location.href).hash.slice(1) : '';
    if (!token || typeof RTCPeerConnection !== 'function') return;
    let controller;
    let timer;
    async function connect() {
      if (document.hidden) return;
      controller = new AbortController();
      const {signal} = controller;
      try {
        await receiveCameraFeed(token, track => {
          if (signal.aborted) return;
          element.srcObject = track ? new MediaStream([track]) : null;
          if (track) void element.play().catch(() => {});
          else { setPlaying(false); onPlaying(false); }
        }, signal);
      } catch { /* Camera Studio may be closed. */ }
      if (!signal.aborted) timer = setTimeout(connect, 3000);
    }
    function visibility() {
      clearTimeout(timer);
      controller?.abort();
      if (document.hidden) {
        element.srcObject = null;
        setPlaying(false);
        onPlaying(false);
      } else void connect();
    }
    void connect();
    document.addEventListener('visibilitychange', visibility);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      controller?.abort();
      clearTimeout(timer);
      element.srcObject = null;
      onPlaying(false);
    };
  }, [url, onPlaying]);

  return <video ref={video} className="cloud-camera-preview" hidden={!playing} muted autoPlay playsInline
    aria-label={copy.cameraPreviewLabel} onPlaying={() => { setPlaying(true); onPlaying(true); }}/>;
}

export function CloudCameraPreview({url, cameraLink, tracking, desktop, focus, testRef}) {
  const video = useRef(null);
  const [devices, setDevices] = useState([]);
  const [selected, select] = useState('');
  const [test, setTest] = useState({mode:'idle', reps:0});
  const [playing, setPlaying] = useState(false);
  const running = test.mode !== 'idle';
  const occupied = tracking || desktop?.ready;
  const preview = test.mode === 'loading' || test.mode === 'testing';

  useEffect(() => {
    const camera = createCameraTest(video.current, setTest);
    testRef.current = camera;
    const leave = () => camera.stop();
    const visibility = () => { if (document.hidden) leave(); };
    window.addEventListener('pagehide', leave);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      testRef.current = null;
      camera.stop();
      window.removeEventListener('pagehide', leave);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [testRef]);

  useEffect(() => {
    if (focus || occupied) testRef.current?.stop();
  }, [focus, occupied, testRef]);

  useEffect(() => {
    const media = navigator.mediaDevices;
    let cancelled = false;
    async function refresh() {
      try {
        const options = await cameraOptions(media);
        if (cancelled) return;
        setDevices(options);
        select(previous => options.some(d => d.id === previous) ? previous : '');
      } catch { /* Default camera remains available before permission. */ }
    }
    void refresh();
    media?.addEventListener?.('devicechange', refresh);
    return () => {
      cancelled = true;
      media?.removeEventListener?.('devicechange', refresh);
    };
  }, [preview]);

  return <>
    <div className="card-head">
      <h2><Video size={20} aria-hidden="true"/>{copy.camera}</h2>
      <a className="studio-link" href={cameraLink} target="_blank" rel="noopener"
        onClick={() => testRef.current?.stop()}>Camera Studio <ArrowUpRight size={16} aria-hidden="true"/></a>
    </div>
    <div className="mini-camera">
      {!running && <StudioFeed url={url} onPlaying={setPlaying}/>}
      <div className="test-stage" hidden={!preview}>
        <video ref={video} muted playsInline autoPlay aria-label="Local camera test"/>
        <span>Test only</span>
      </div>
      {!occupied && !playing && <div className="camera-controls">
        <label className="camera-source-select">
          <select className="control" aria-label="Camera device" value={selected} disabled={running}
            onChange={event => select(event.target.value)}>
            <option value="">Default camera</option>
            {devices.map(device => <option key={device.id} value={device.id}>{device.name}</option>)}
          </select>
          <ChevronDown size={16} aria-hidden="true"/>
        </label>
        <button type="button" className="btn test-camera-button"
          onClick={() => running ? testRef.current.stop() : testRef.current.start(selected)}>
          {running ? <Square size={14} aria-hidden="true"/> : <ScanLine size={16} aria-hidden="true"/>}
          {running ? 'Stop Camera' : 'Start Camera'}
        </button>
      </div>}
      <div className="camera-feedback" role="status" data-error={!!test.error}>
        {occupied || playing
          ? <span className="camera-connected">{desktop?.ready ? 'Windows counter active' : tracking ? 'Camera tracking' : 'Studio preview'}</span>
          : <>
            <span>{test.error || test.hint || (test.reps ? 'Test finished · Local only' : 'Test locally · No changes to squats owed')}</span>
            {(running || test.reps > 0) && <strong>{test.reps} test {test.reps === 1 ? 'rep' : 'reps'}</strong>}
          </>}
      </div>
      <div className="counter-connection">
        <Monitor size={16} aria-hidden="true"/> Windows counter
        <span data-online={!!desktop?.online}>{counterStatus(desktop)}</span>
      </div>
    </div>
  </>;
}
