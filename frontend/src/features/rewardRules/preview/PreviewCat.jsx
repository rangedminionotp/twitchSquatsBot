import {useEffect, useRef} from 'react';
import {mascot, playSprite} from '../../../../../static/cloud/mascot.js';

export function PreviewCat({feeding}) {
  const cat = useRef(null);
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    let animation;
    function play() {
      animation?.cancel();
      animation = playSprite(cat.current, feeding ? mascot.fries : mascot.standby,
        {loop:true,reduced:media.matches});
    }
    play();
    media.addEventListener('change',play);
    return () => { animation?.cancel(); media.removeEventListener('change',play); };
  },[feeding]);
  return <div className="preview-cat" ref={cat} id="previewCat" aria-hidden="true"/>;
}
