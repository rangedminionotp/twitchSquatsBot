const LAST_SQUAT_FRAME = 13;
const LAST_FRAME = 17;
const down = Array.from({length: 13}, (_, i) => [i + 1, i === 12 ? 160 : 45]);
const up = Array.from({length: 13}, (_, i) => [12 - i, 40]);
const sparkle = [[14, 160]];
const cheer = [[15, 160], [16, 160], [15, 160], [16, 230]];

export function depthFrame(depth) {
  return Number.isFinite(depth) ? Math.round(Math.max(0, Math.min(1, depth)) * LAST_SQUAT_FRAME) : 0;
}

export function createSquatCat(img, original) {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let depth = null;
  let animation;
  let stale;
  let blink;
  let resting = false;

  function paint(frame) {
    img.dataset.frame = frame ? String(frame) : '';
    img.style.objectPosition = `${100 * frame / LAST_FRAME}% 0`;
    const useSprite = img.naturalWidth > 0 && (frame !== 0 || !original.naturalWidth);
    img.hidden = !useSprite;
    original.hidden = useSprite || !original.naturalWidth;
  }
  function loaded() { if (!animation) paint(reducedMotion.matches ? 0 : depthFrame(depth)); }
  img.addEventListener('load', loaded);
  original.addEventListener('load', loaded);
  paint(0);
  const idle = setInterval(() => {
    if (resting || document.hidden || reducedMotion.matches || depth !== null || animation || !img.naturalWidth) return;
    paint(17);
    blink = setTimeout(() => { if (!animation) paint(depthFrame(depth)); }, 125);
  }, 6500);
  function destroy() {
    clearInterval(idle);
    clearTimeout(blink);
    clearTimeout(animation);
    clearTimeout(stale);
    img.removeEventListener('load', loaded);
    original.removeEventListener('load', loaded);
    window.removeEventListener('pagehide', onPageHide);
  }
  function onPageHide(event) { if (!event.persisted) destroy(); }
  window.addEventListener('pagehide', onPageHide);

  return {
    destroy,
    rest(value) {
      if (resting === value) return;
      resting = value;
      if (!resting) return;
      depth = null;
      clearTimeout(stale);
      clearTimeout(blink);
      if (!animation) paint(0);
    },
    follow(value) {
      if (resting) return;
      depth = Number.isFinite(value) ? value : null;
      clearTimeout(stale);
      if (!animation && !reducedMotion.matches) paint(depthFrame(depth));
      if (depth !== null) {
        stale = setTimeout(() => {
          depth = null;
          if (!animation) paint(0);
        }, 1000);
      }
    },
    rep({complete, manual, celebrationOnly = false}) {
      clearTimeout(animation);
      animation = undefined;
      const frames = reducedMotion.matches ? [[complete ? 16 : 14, 550]]
        : [...(!celebrationOnly && (manual || depth === null) ? [...down, ...up] : []), ...sparkle, ...(complete ? cheer : [])];
      function next() {
        const step = frames.shift();
        if (!step) {
          animation = undefined;
          paint(reducedMotion.matches ? 0 : depthFrame(depth));
          return;
        }
        paint(step[0]);
        animation = setTimeout(next, step[1]);
      }
      next();
    },
  };
}
