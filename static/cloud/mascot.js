// Replace these sources and frame sequences when changing the cloud mascot.
export const mascot = {
  viewerAvatar: '/assets/home-sweat-cat-8044eeeabe.webp',
  resting: '/assets/home-cat.png',
  dice: '/assets/alert-dice.png',
  poster: clip=>`/assets/${clip}-poster.webp`,
  subscription: clip=>`/assets/${clip}.webp`,
  counter: {
    idle: {src:'/assets/counter-idle.webp', still:'/assets/counter-idle.png'},
    pairing: {src:'/assets/counter-pairing.webp', still:'/assets/counter-pairing.png'},
    paired: {src:'/assets/counter-paired.webp', still:'/assets/counter-paired.png'},
    retry: {src:'/assets/counter-retry.webp', still:'/assets/counter-retry.png'},
  },
  radio: {
    idle:'/assets/radio-idle.webp', still:'/assets/radio-idle.png',
    signal:'/assets/radio-signal.png', connect:'/assets/radio-connect.webp',
    connected:'/assets/radio-connected.png', duration:1480,
  },
  lift: {
    ready:'/assets/lift-ready0.png', blink:'/assets/lift-blink.png', cheer:'/assets/lift-cheer0.png',
    rep:{src:'/assets/lift-rep.webp', duration:862},
    complete:{src:'/assets/lift-complete.webp', duration:920},
  },
  setupComplete: '/assets/setup-complete-cat-5cf2c3a595.webp',
  rankingTrophy: '/assets/ranking-trophy-cat-8942710dcd.webp',
  rankingFeeder: '/assets/ranking-feeder-cat-2ea9c74325.webp',
  rankingInspector: {
    src:'/assets/Exerfries-Squat-Inspector.webp',
    fallback:'/assets/Exerfries-Squat-Inspector.gif',
    still:'/assets/Exerfries-Squat-Inspector-still.gif',
  },
  lifting: '/static/control/squat-cat-original.svg',
  tracking: '/static/control/squat-cat.png',
  surprise: {src:'/assets/home-cat-surprised.png', overlayMs:1250},
  fries: {
    src:'/assets/home-cat-feeding.png', width:96, height:84, columns:6,
    frames:[[0,70], [1,210], [2,220], [3,220], [4,210], [5,140]],
  },
  standby: {
    src:'/assets/exerfries-standby.png', width:64, height:56, columns:10,
    frames:[[0,1400], [1,130], [0,830], [2,80], [3,80], [4,80], [5,80], [6,80],
      [7,80], [8,80], [9,240], [8,75], [7,75], [6,75], [5,75], [4,75], [3,75], [2,75], [0,620]],
  },
};

export function spriteStyle(clip) {
  return {
    aspectRatio: `${clip.width} / ${clip.height}`,
    backgroundImage: `url("${clip.src}")`,
    backgroundSize: `${clip.columns * 100}% 100%`,
    backgroundPositionX: framePosition(clip, clip.frames[0][0]),
  };
}

function framePosition(clip, frame) {
  return `${100 * frame / Math.max(1, clip.columns - 1)}%`;
}

export function playSprite(element, clip, {loop = false, reduced = false} = {}) {
  Object.assign(element.style, spriteStyle(clip));
  if (reduced) return;
  const duration = clip.frames.reduce((total, [, ms]) => total + ms, 0);
  let elapsed = 0;
  const keyframes = clip.frames.map(([frame, ms]) => {
    const offset = elapsed / duration;
    elapsed += ms;
    return {offset, backgroundPositionX:framePosition(clip, frame), easing:'steps(1, end)'};
  });
  keyframes.push({...keyframes.at(-1), offset:1});
  return element.animate(keyframes, {duration, iterations:loop ? Infinity : 1, fill:'forwards'});
}
