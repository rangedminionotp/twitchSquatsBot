import {useEffect, useRef} from 'react';
import {createSquatCat} from '../../../../../static/control/js/squat-cat.js';

export function useMascot(item, paused, {celebration = null, inferCompletion = true} = {}) {
  const still = useRef(null);
  const sprite = useRef(null);
  const player = useRef(null);
  const previous = useRef(null);
  useEffect(() => {
    const animation = createSquatCat(sprite.current, still.current);
    player.current = animation;
    const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('squat-capture:pose-depth') : null;
    if (channel) channel.onmessage = ({data}) => animation.follow(data);
    return () => { channel?.close(); animation.destroy(); player.current = null; };
  }, []);
  useEffect(() => {
    player.current?.rest(paused);
    const old = previous.current;
    previous.current = item;
    if (old && !paused && !celebration) {
      if (old.id === item?.id && item.done > old.done) player.current?.rep({complete:false});
      else if (inferCompletion && old.id !== item?.id) player.current?.rep({complete:true});
    }
  }, [item, paused, celebration, inferCompletion]);
  useEffect(() => {
    if (celebration) player.current?.rep({complete:true, celebrationOnly:true});
  }, [celebration]);
  return {still, sprite};
}
