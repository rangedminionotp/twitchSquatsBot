import {preview} from './config.js'
import {hasResult} from './revenge.js'
import {quote} from './tipRules.js'
import {alertFor} from './tipAlerts.js'

const config=preview.support
export const startGoal=(raised=0,target=config.goal)=>({raised,target,bonus:0,shuffle:null,last:null})
export const openingGoal=startGoal(config.raised)
export function tipBlock(s){
  if (s.paused) return 'Play is paused'
  if (s.helpOnly) return 'Help only is on'
  if (s.workout) return 'Finish your workout first'
  if (s.invite) return 'Respond to your challenge first'
  if (hasResult(s,'play')) return 'Review your challenge result first'
  return ''
}

export const contributed=s=>s.added+(s.goal?.bonus??0)

export function settleTip(s,receipt,now,round=s.round){
  if (round!==s.round || tipBlock(s)) return false
  const pending=s.pendingTip
  if (pending && (pending.event!==receipt?.id || pending.round!==round ||
      Number(receipt?.quantity)!==Number(pending.amount))) return false
  if(!receipt?.id || !Number.isSafeInteger(receipt.added) || receipt.added<0 ||
    s.receiptIds.includes(receipt.id)) return false
  const payment=quote(receipt.quantity)
  if(!payment) return false
  const {quantity,tier}=payment
  const {added}=receipt
  const goal=s.goal??structuredClone(openingGoal)
  const cents=Math.round(goal.raised*100)+Math.round(quantity*100)
  if(!Number.isSafeInteger(cents)||!Number.isSafeInteger(s.owed+added)) return false
  const awarded=goal.raised<goal.target && cents>=goal.target*100
  const {clip,shuffle}=alertFor(tier,added,goal.shuffle)
  goal.shuffle=shuffle
  goal.last={...receipt,clip,quantity,awarded,now}
  goal.raised=cents/100
  // Tips and Paw Coin redemptions have independent limits.
  goal.bonus+=added
  s.receiptIds.push(receipt.id)
  delete s.pendingTip
  s.goal=goal
  s.owed+=added
  s.feed.unshift({label:'Demo tip',amount:added,receipt:receipt.id,now})
  return true
}
