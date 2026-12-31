import {bonusPreview} from '../../static/cloud/rewardMath.mjs'
import {preview} from './config.js'
import {tipTier} from './tipAlerts.js'

const config=preview.support
export function quote(value,settings){
  if(!/^\d{1,7}(?:\.\d{1,2})?$/.test(String(value))) return null
  const quantity=Number(value)
  if(quantity>config.maximum) return null
  const tier=tipTier(quantity)
  if(!tier) return null
  const selection={quantity,tier}
  if(!settings) return selection
  const {rate,mode,used,bonuses}=settings
  if(!rate.enabled||mode==='points') return {...selection,added:0,blocked:true}
  const remaining=rate.daily_limit?Math.max(0,rate.daily_limit-used):Infinity
  // The settlement service checks the per-event ceiling before the daily limit.
  const {base,total,capped}=bonusPreview('streamlabs',quantity,{bonuses},{streamlabs:{...rate,daily_limit:0}})
  if(total>settings.max_event) return {...selection,tooLarge:true}
  const added=Math.min(total,remaining)
  return {...selection,added,base:Math.min(added,base),bonus:Math.max(0,added-base),
    capped:!!capped||added<total}
}
