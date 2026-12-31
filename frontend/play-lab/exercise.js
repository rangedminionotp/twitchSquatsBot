import {moves, rules} from './config.js'
import {earn} from './wallet.js'

export const zeros = () => Object.fromEntries(Object.keys(moves).map(key=>[key,0]))

function credit(s,w,count,now) {
  const key=w.key, rate=moves[key].rate
  earn(s,w,count,now,moves[key])
  if (!w.challenge) return
  const current=(w.partial[key]??0)+count
  w.groups+=Math.floor(current/rate)
  w.partial[key]=current%rate
  if (w.groups===rules.target) {
    s.resultRevision=s.rev+1
    s.resultSeen={}
    s.result={kind:'cleared',gain:w.gain,reps:w.reps}
    s.workout=null
  }
}
export const remaining = w => (rules.target-w.groups)*moves[w.key].rate-(w.partial[w.key]??0)
export function session(key,challenge,now) {
  return {key,challenge,reps:0,gain:0,groups:0,partial:zeros(),paused:false,start:now,elapsed:0}
}

export function exercise(s,action,now){
  const w=s.workout, {type,key}=action
  switch(type){
    case 'start':
      if(w || s.paused || s.invite || !Object.hasOwn(moves,key)) return false
      s.workout=session(key,false,now)
      s.workout.goal=rules.target*moves[key].rate-(s.remainder[key]??0)
      return true
    case 'switch':
      if (!w || !Object.hasOwn(moves,key)) return false
      w.key=key
      return true
    case 'pause':
      if(!w || s.paused) return false
      if (!w.paused) w.elapsed+=now-w.start
      w.paused=!w.paused
      w.start=now
      return true
    case 'rep':
      if (!w || w.paused || s.paused || key!==w.key || !rules.repSteps.includes(action.count)) return false
      credit(s,w,w.challenge?Math.min(action.count,remaining(w)):action.count,now)
      return true
    case 'finish':
      if(!w) return false
      s.workout=null
      if (w.challenge) {s.joined=false; s.nextInvite=now+rules.cooldownMs}
      return true
    default: return false
  }
}
