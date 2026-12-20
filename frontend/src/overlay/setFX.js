import {makeShuffle} from './daydream.js';

import {grouped, titlesOf} from '../studio/catalog.js';
export const setClips = titlesOf(grouped('set'));
export const allSetClips = Object.freeze(Object.keys(setClips));
export const defaultSetVolume = 35;
export const setDuration = 2600;

export function setPicks(theme) {
  return Array.isArray(theme.setAnimations) ? allSetClips.filter(id=>theme.setAnimations.includes(id)) : [];
}

export function setGain(theme, embedded=false) {
  const percent = theme.setVolume ?? defaultSetVolume;
  return !embedded && theme.alertSounds!==false && Number.isInteger(percent) && percent>0 && percent<=100
    ? percent/100 : 0;
}

// Each Browser Source starts from a baseline. Remember completed sets even when
// disabled by an empty selection, so editing settings cannot replay a recent set.
export function setInbox(random=Math.random) {
  const draw = makeShuffle(random);
  const seen = new Set();
  let lifetime;
  return (snapshot, picks, preview, route) => {
    const fresh = [];
    // A trial is a named clip, independent of lifetime, real set IDs and shuffle order.
    if (preview?.id && Object.hasOwn(setClips,preview.animation)) {
      const id = 'preview:'+preview.id;
      if (!seen.has(id)) {
        seen.add(id);
        fresh.push({kind:'set',id,preview:true,clip:preview.animation});
      }
    }
    if (!Number.isSafeInteger(snapshot?.lifetime)) return fresh;
    const advanced = lifetime!=null && snapshot.lifetime>lifetime;
    lifetime = Math.max(lifetime ?? 0,snapshot.lifetime);
    for (const item of snapshot.completed_sets ?? []) {
      const id = 'set:'+item.id;
      if (!item.id || seen.has(id) || !Number.isSafeInteger(item.target) ||
          item.target<1 || !Number.isSafeInteger(item.reps) || item.reps<item.target) continue;
      seen.add(id);
      if(advanced && route) {
        const effect=route({kind:'set',id,reps:item.reps});
        if(effect!==undefined) {
          if(effect) fresh.push(effect);
          continue;
        }
      }
      if (advanced && picks.length)
        fresh.push({kind:'set',id,reps:item.reps,clip:draw(picks)});
    }
    while (seen.size>256) seen.delete(seen.values().next().value);
    return fresh;
  };
}
