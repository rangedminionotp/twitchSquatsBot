import {useEffect, useState} from 'react';
import {supporterAvatarsUrl} from './data.js';

export function useSupporterAvatars(viewers) {
  const url = supporterAvatarsUrl(viewers);
  const [avatars, setAvatars] = useState({});
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    fetch(url, {signal:controller.signal}).then(response => response.ok ? response.json() : {})
      .then(result => { if (!controller.signal.aborted && result.avatars) setAvatars(previous => ({...previous, ...result.avatars})); })
      .catch(() => {});
    return () => controller.abort();
  }, [url]);
  return avatars;
}
