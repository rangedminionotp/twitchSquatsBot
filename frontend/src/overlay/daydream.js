export const daydreamMs = 6000;

// Streamlabs' embedded Chromium may not support CSS container queries.
// Use the frozen card's height, independent of the browser source viewport.
export function alertLayout(height) {
  if (height >= 190) return 'stacked';
  return height < 96 ? 'compact' : 'inline';
}

export const stretcherSounds = {mochi:'Mochi',arcade:'Arcade',off:'Silent'};

export const soundDefaults = {alertSounds:true,subVolume:70,stretcherVolume:100,stretcherSound:'mochi'};

// Only the broadcast source or a deliberately started local trial should make sound.
export function alertMedia(clip, theme = {}, embedded = false, localTrial = false) {
  const silent = {src:null,volume:0};
  if (theme.alertSounds===false || (embedded && !localTrial)) return silent;
  const gift = clip==='stretcher';
  const field = gift ? 'stretcherVolume' : 'subVolume';
  const percent = theme[field] ?? soundDefaults[field];
  if (!Number.isInteger(percent) || percent<=0 || percent>100) return silent;
  const sound = theme.stretcherSound ?? soundDefaults.stretcherSound;
  if (gift ? !['mochi','arcade'].includes(sound) : !Object.hasOwn(subClips,clip)) return silent;
  const file = gift ? 'stretcher-'+sound : clip;
  return {src:`/assets/${file}.webm`,volume:percent/100};
}

export const subClips = {
  'fry-day':'Fry Day',
  'lift-off':'Lift Off',
  'extra-life':'Extra Life',
  'peachy-daydream':'Peachy Daydream',
};

// Each player has its own bag. Previewing a clip never changes the broadcast order.
export function makeShuffle(random = Math.random) {
  const remaining = new Set();
  let last;
  return () => {
    if (!remaining.size) Object.keys(subClips).forEach(key=>remaining.add(key));
    const choices = [...remaining].filter(key=>key!==last);
    last = choices[Math.floor(random()*choices.length)];
    remaining.delete(last);
    return last;
  };
}

// Preserve the existing reaction preference until the streamer makes an explicit choice.
export function daydreamEnabled(theme, reactions) {
  return theme.mascot !== false && (theme.peachyDaydream ?? ['both','surprise'].includes(reactions));
}

// Snapshots overlap by six seconds. Remember IDs across empty heartbeats and reconnects.
export function subscriptionInbox(random = Math.random) {
  const nextClip = makeShuffle(random);
  const seen = new Set();
  return (events = [], enabled = true) => {
    const fresh = [];
    for (const item of events) {
      const gift = item.kind==='gift' && Number.isSafeInteger(item.quantity) && item.quantity>=5;
      if (!item.id || seen.has(item.id) || (!gift && !['sub','resub'].includes(item.kind)) ||
          !Number.isSafeInteger(item.added) || item.added < 0) continue;
      seen.add(item.id);
      if (enabled) fresh.push({...item,clip:gift ? 'stretcher' : nextClip()});
    }
    while (seen.size > Math.max(256,events.length)) seen.delete(seen.values().next().value);
    return fresh;
  };
}
