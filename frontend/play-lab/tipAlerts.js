import {allSubClips,drawSub} from '../src/overlay/daydream.js'
import {match} from '../src/studio/playback.js'
import {preview} from './config.js'

const config=preview.support
const groups={subscriptions:allSubClips}
export const tiers=config.tiers.map(t=>({...t,picks:t.picks??groups[t.group]}))
const rules=[{enabled:true,trigger:{type:'donation'},tiers}]

export function tipTier(quantity){
  return match(rules,{type:'donation',quantity})?.tier
}

export function alertFor(tier,added,shuffle){
  if(!added) return {clip:null,shuffle}
  if(tier.picks.length===1) return {clip:tier.picks[0],shuffle}
  const next=drawSub(tier.picks,shuffle)
  return {clip:next.last,shuffle:next}
}
