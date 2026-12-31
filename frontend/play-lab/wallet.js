import {shop, rules} from './config.js'
export function blocked(s,key) {
  const item=shop[key]
  if (!Object.hasOwn(shop,key)) return 'Unknown reward'
  if (!Number.isSafeInteger(item.change) || !Number.isSafeInteger(item.price) || item.price<0) return 'Reward unavailable'
  if (s.paused) return 'Play is paused'
  if (item.change>0 && s.helpOnly) return 'Help only'
  if (item.change<0 && s.owed+item.change<0) return s.owed?'Not enough squats owed':'Nothing owed'
  if ((item.change>0 && s.added+item.change>rules.limit) || (item.change<0 && s.forgiven-item.change>rules.limit)) return 'Round limit reached'
  if (s.coins<item.price) return 'Need '+(item.price-s.coins)+' more'
  return ''
}

export function redeem(s,key,now){
  if(blocked(s,key) || s.workout || s.invite) return false
  const {price,name,change}=shop[key]
  s.coins-=price
  s.owed+=change
  s.added+=Math.max(0,change)
  s.forgiven+=Math.max(0,-change)
  s.history.unshift({label:name,amount:-price,now})
  s.feed.unshift({label:name,amount:change,now})
  return true
}

export function earn(s,w,count,now,move){
  const key=w.key, rate=move.rate
  w.reps+=count
  const progress=(s.remainder[key]??0)+count
  s.remainder[key]=progress%rate
  const reward=Math.min(Math.max(0,rules.daily-s.earned),Math.floor(progress/rate))
  if (reward) {
    s.coins+=reward
    s.earned+=reward
    w.gain+=reward
    s.history.unshift({label:move.name,amount:reward,now})
  }
}
