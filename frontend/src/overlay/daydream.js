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
export function alertMedia(clip, theme = {}, embedded = false, localTrial = false, kind) {
  const silent = {src:null,volume:0};
  if (theme.alertSounds===false || (embedded && !localTrial)) return silent;
  const gift = clip==='stretcher';
  const field = (kind ? kind==='gift' : gift) ? 'stretcherVolume' : 'subVolume';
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

export const previewClips = {...subClips, stretcher:'Stretcher'};

export const allSubClips = Object.freeze(Object.keys(subClips));

// Only legacy designs infer the selection from the old switch or reaction preference.
export function selectedClips(theme, reactions) {
  if (Array.isArray(theme.subAnimations))
    return allSubClips.filter(key=>theme.subAnimations.includes(key));
  return (theme.peachyDaydream ?? ['both','surprise'].includes(reactions)) ? allSubClips : [];
}

export const allGiftClips = Object.freeze(Object.keys(previewClips));

// Older saves coupled the gift alert to the subscription switch.
export function giftClips(theme, subs) {
  if (Array.isArray(theme.giftAnimations))
    return allGiftClips.filter(id=>theme.giftAnimations.includes(id));
  return subs.length ? ['stretcher'] : [];
}

export function daydreamEnabled(theme, reactions) {
  return theme.mascot !== false && selectedClips(theme,reactions).length>0;
}

// A sender can wait for acknowledgement before committing this draw.
export function drawSub(picks, previous, random = Math.random) {
  const key = picks.join(',');
  const remaining = previous?.key===key && previous.remaining.length ? previous.remaining : picks;
  const choices = remaining.filter(id=>remaining.length===1 || id!==previous?.last);
  const last = choices.length ? choices[Math.floor(random()*choices.length)] : null;
  return {key,last,remaining:remaining.filter(id=>id!==last)};
}

export function makeShuffle(random = Math.random) {
  let previous;
  return (picks = allSubClips) => {
    previous = drawSub(picks,previous,random);
    return previous.last;
  };
}

// A new trial replaces only the previous trial, even when switching to a short reaction.
// Keep real alerts in order and leave a playing clip alone on repeated snapshots.
export function updateAlertQueue(items, fresh, picks, preview, gifts = giftClips({},picks), sets = []) {
  const kept = items.filter(item=>item.preview
    ? !preview?.id || item.id==='preview:'+preview.id
    : (item.kind==='set' ? sets : item.kind==='gift' ? gifts : picks).includes(item.clip));
  if (fresh.length) return [...kept,...fresh];
  return kept.length===items.length ? items : kept;
}

// Snapshots overlap by six seconds. Remember IDs across empty heartbeats and reconnects.
export function subscriptionInbox(random = Math.random) {
  const nextClip = makeShuffle(random);
  const nextGift = makeShuffle(random);
  const seen = new Set();
  return (events = [], enabled = true, preview, picks = allSubClips, gifts = giftClips({},picks)) => {
    const fresh = [];
    for (const item of events) {
      const gift = item.kind==='gift' && Number.isSafeInteger(item.quantity) && item.quantity>=5;
      if (!item.id || seen.has(item.id) || (!gift && !['sub','resub'].includes(item.kind)) ||
          !Number.isSafeInteger(item.added) || item.added < 0) continue;
      seen.add(item.id);
      const pool = gift ? gifts : picks;
      if (enabled && pool.length) fresh.push({...item,clip:gift ? nextGift(pool) : nextClip(pool)});
    }
    // A manual trial shares the playback queue but never draws from the shuffle bag.
    if (preview?.id && Object.hasOwn(previewClips,preview.animation) &&
        Number.isSafeInteger(preview.added) && preview.added >= 0) {
      const id = 'preview:'+preview.id;
      const gift = preview.quantity===5 || preview.animation==='stretcher';
      if (!seen.has(id) && (!gift || preview.quantity===5)) {
        seen.add(id);
        fresh.push({id,preview:true,clip:preview.animation,viewer:'Preview',
          kind:gift?'gift':'sub',quantity:preview.quantity,added:preview.added});
      }
    }
    while (seen.size > Math.max(256,events.length+1)) seen.delete(seen.values().next().value);
    return fresh;
  };
}
