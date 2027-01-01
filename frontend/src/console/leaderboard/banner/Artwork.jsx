import {useState} from 'react';

export function Artwork({asset,active,onReady}) {
  const {src,still,fallback,width,crop:[x,y,w,h],pixelated} = asset;
  const [useStill,setUseStill] = useState(false);
  const [unavailable,setUnavailable] = useState(false);
  // <picture> selects GIF on browsers without WebP support. If the selected
  // animation is blocked by the media budget, skip straight to the small still.
  function handleError({currentTarget}) {
    if (still && !useStill && currentTarget.currentSrc !== new URL(still,document.baseURI).href) {
      setUseStill(true);
      return;
    }
    // Even if every source fails, retire the previous tab's mascot.
    setUnavailable(true);
    onReady();
  }
  if (unavailable) return null;
  return <picture key={useStill ? 'still' : 'original'} className="ranking-art" data-active={active}>
    {still && !useStill && <source media="(prefers-reduced-motion: reduce)" srcSet={still}/>}
    {fallback && !useStill && <source type="image/webp" srcSet={src}/>}
    <img alt="" draggable="false" loading="lazy" src={useStill ? still : fallback || src} onLoad={onReady}
      onError={handleError}
      style={{width:100*width/w+'%', left:-100*x/w+'%', top:-100*y/h+'%',
        imageRendering:pixelated ? 'pixelated' : undefined}}/>
  </picture>;
}
