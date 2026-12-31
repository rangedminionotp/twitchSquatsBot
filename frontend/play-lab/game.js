import {settleTip,startGoal,openingGoal} from './tipLedger.js'
import {exercise,zeros} from './exercise.js'
import {revenge} from './revenge.js'
import {redeem} from './wallet.js'
export {remaining} from './exercise.js'
export {blocked} from './wallet.js'
export {reflectBlock} from './revenge.js'

import {moves, shop, rules, preview} from './config.js'
export {moves, shop, rules}
export const day = time => new Date(time).toDateString()
const newRound = () => ({hostReps:0, added:0, forgiven:0, energy:rules.cost, joined:false, reflected:false,
  nextInvite:0, invite:null, workout:null, result:null, resultSeen:{}, paused:false, helpOnly:false})
export const initial = (id, now=Date.now()) => ({
  id, rev:0, round:1, owed:preview.openingDebt, coins:0, earned:0, today:day(now), remainder:zeros(),
  history:[], feed:[], goal:structuredClone(openingGoal), ...newRound(),
})
// Call under one exclusive storage lock. Every command is bound to the revision rendered.
export function transition(state,action,now=Date.now()) {
  if(state.pendingTip && !['tip','tick'].includes(action.type)) return state
  const s=structuredClone(state)
  s.receiptIds ??= s.feed.map(row=>row.receipt).filter(Boolean)
  if(s.today!==day(now)) { s.today=day(now); s.earned=0 }
  if(s.invite && s.invite.until<=now) {
    s.invite=null
    s.nextInvite=now+rules.cooldownMs
  }
  const w=s.workout, {type,key}=action
  switch(type) {
    case 'tick':
      if (s.today===state.today && s.invite?.until===state.invite?.until) return state
      break
    case 'tip':
      if(!settleTip(s,key,now,action.round)) return state
      break
    case 'goal': {
      const goal=s.goal??structuredClone(openingGoal)
      if(goal.last || !Number.isSafeInteger(key) || key<=goal.raised || key>preview.support.maximum) return state
      s.goal={...goal,target:key}
      break
    }
    case 'round':
      s.goal=startGoal(0,s.goal?.target)
      Object.assign(s,newRound(),{energy:0,round:s.round+1,feed:[],helpOnly:state.helpOnly})
      break
    case 'pausePlay':
      s.paused=!s.paused
      if (s.paused) {
        s.invite=null
        if(w && !w.paused) { w.elapsed+=now-w.start; w.paused=true }
      }
      break
    case 'helpOnly': s.helpOnly=!s.helpOnly; break
    case 'hostRep': case 'hostSet': {
      const n=Math.min(s.owed,type==='hostRep'?1:rules.cost)
      if (!n) return state
      s.owed-=n
      s.energy+=n
      s.hostReps=(s.hostReps??0)+n
      s.feed.unshift({label:'Streamer workout',amount:-n,now})
      break
    }
    case 'buy':
      if (!redeem(s,key,now)) return state
      break
    default:
      if (!exercise(s,action,now) && !revenge(s,action,now)) return state
  }
  s.rev++
  return s
}
