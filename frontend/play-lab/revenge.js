import {moves, rules} from './config.js'
import {session} from './exercise.js'
export function reflectBlock(s) {
  if (s.reflected) return 'Mirror used this round'
  if (s.helpOnly) return 'Help only'
  if (s.added+rules.target>rules.limit) return 'Round limit reached'
  return ''
}

const audience=role=>role==='play'?'viewer':'host'
export const hasResult=(s,role)=>!!s.result && !s.resultSeen?.[audience(role)]

export function revenge(s,action,now){
  const w=s.workout, {type,key}=action
  switch(type){
    case 'dismiss':
      if(!hasResult(s,key)) return false
      s.resultSeen={...s.resultSeen,[audience(key)]:true}
      if(s.resultSeen.viewer && s.resultSeen.host) s.result=null
      return true
    case 'join':
      if (s.paused || w || s.invite) return false
      s.joined=!s.joined
      return true
    case 'invite':
      if (!s.joined || w || s.invite || s.energy<rules.cost || s.paused || now<s.nextInvite) return false
      if(key!=null && !Object.hasOwn(moves,key)) return false
      s.result=null
      s.resultSeen={}
      s.invite={until:now+rules.inviteMs,move:key??Object.keys(moves)[0]}
      return true
    case 'skip': case 'leave': case 'accept': case 'reflect':
      if (!s.invite || s.paused) return false
      if (type==='skip' || type==='leave') {
        s.nextInvite=now+rules.cooldownMs
        if (type==='leave') s.joined=false
      } else {
        if (type==='reflect') {
          if (reflectBlock(s)) return false
          s.reflected=true
          s.added+=rules.target
          s.owed+=rules.target
          s.resultRevision=s.rev+1
          s.result={kind:'reflected',owed:s.owed}
          s.feed.unshift({label:'Reflect',amount:rules.target,now})
        } else {
          if (!Object.hasOwn(moves,key)) return false
          s.workout=session(key,true,now)
        }
        s.energy-=rules.cost
      }
      s.invite=null
      return true
    default: return false
  }
}
