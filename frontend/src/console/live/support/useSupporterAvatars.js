import {request} from '../../../../../static/cloud/api.js';
import {useEffect, useState} from 'react';
import {supporterAvatarsUrl} from '../../local/data.js';

export function useSupporterAvatars(viewers) {
  const url = supporterAvatarsUrl(viewers);
  const [avatars, setAvatars] = useState({});
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    request(url, undefined, undefined, {signal:controller.signal})
      .then(result => { if (!controller.signal.aborted && result.avatars) setAvatars(previous => ({...previous, ...result.avatars})); })
      .catch(() => {});
    return () => controller.abort();
  }, [url]);
  return avatars;
}
