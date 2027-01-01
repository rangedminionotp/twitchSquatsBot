import {useEffect, useState} from 'react';

export function usePoseDepth(active) {
  const [depth, setDepth] = useState(null);
  useEffect(() => {
    if (!active || typeof BroadcastChannel !== 'function') return;
    const channel = new BroadcastChannel('squat-capture:pose-depth');
    let timeout;
    channel.onmessage = ({data}) => {
      clearTimeout(timeout);
      setDepth(Number.isFinite(data) ? data : null);
      if (Number.isFinite(data)) timeout = setTimeout(() => setDepth(null), 1000);
    };
    return () => {
      clearTimeout(timeout);
      channel.close();
      setDepth(null);
    };
  }, [active]);
  return active ? depth : null;
}
