import {useEffect, useRef, useState} from 'react';
import {receiveCameraFeed} from '../../../static/capture/feed-peer.js';
import copy from '../resourceProvider/ConsoleView.js';

export function CloudCameraPreview({url, cameraLink, tracking, desktop}) {
  const video = useRef(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    setPlaying(false);
    const token = url ? new URL(url).hash.slice(1) : '';
    if (!token || typeof RTCPeerConnection !== 'function') return;
    const controller = new AbortController();
    const {signal} = controller;
    let timer;
    async function connect() {
      try {
        await receiveCameraFeed(token, track => {
          if (signal.aborted) return;
          const element = video.current;
          element.srcObject = track ? new MediaStream([track]) : null;
          if (track) void element.play().catch(() => {});
          else setPlaying(false);
        }, signal);
      } catch { /* Camera Studio may be closed. */ }
      if (!signal.aborted) timer = setTimeout(connect, 3000);
    }
    void connect();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [url]);

  return <>
    <div className="cloud-camera-status">
      <span>{desktop?.ready ? 'Windows counter · Live sync'
        : playing || tracking ? copy.cameraConnected
        : desktop?.online ? 'Windows counter · Local only' : copy.cameraOff}</span>
      <a className="btn btn-secondary camera-open" href={cameraLink} target="_blank" rel="noopener">{copy.openCamera}</a>
    </div>
    <video ref={video} className="cloud-camera-preview" hidden={!playing} muted autoPlay playsInline
      aria-label={copy.cameraPreviewLabel} onPlaying={() => setPlaying(true)}/>
  </>;
}
