import {useEffect, useRef, useState} from 'react';
import {receiveCameraFeed} from '../../../../../static/capture/feed-peer.js';
import copy from '../../../resourceProvider/console/ConsoleView.js';

export function StudioFeed({url, onPlaying}) {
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
