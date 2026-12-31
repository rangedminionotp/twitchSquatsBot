import {useState} from 'react'
import {SlidersHorizontal,Plus,X} from 'lucide-react'
import {donations as copy} from '../../static/cloud/resourceProvider/donations.js'
import {useDonations} from './useDonations.js'

function Numeric({label,value,change,price=false,limit=false}){
  return <label>{label}<input type="number" required min={price ? 0.01 : limit ? 0 : 1}
    step={price?'any':1} max={price?1000000:100000} value={value}
    onChange={e=>change(price||e.target.value===''?e.target.value:Number(e.target.value))}/></label>
}
export function DonationRules({id}){
  const {settings,save,error}=useDonations(id)
  const [draft,set]=useState(null),[message,notify]=useState(''),[busy,wait]=useState(false)
  const change=(key,value)=>set({...draft,rate:{...draft.rate,[key]:value}})
  const bonus=(i,patch)=>set({...draft,bonuses:draft.bonuses.map((b,j)=>i===j?{...b,...patch}:b)})
  async function submit(e){
    e.preventDefault()
    wait(true)
    try{
      await save(draft)
      set(null)
      notify('Saved in this local preview.')
    } catch(e){notify(e.message)}
    finally{wait(false)}
  }
  return <section className="panel labRules">
    <h2 className="row"><SlidersHorizontal/>Donations <small>Local only</small></h2>
    {settings&&<><p>{copy.summary(settings.rate,true)} · {copy.limitSummary(settings.rate.per_tip_limit,settings.rate.daily_limit)}</p>
      {!draft?<button className="wide" onClick={()=>{set(settings);notify('')}}>Edit local rules</button>:
      <form onSubmit={submit}><fieldset disabled={busy}>
        <div className="row wrap">
          <label><input type="checkbox" checked={draft.rate.enabled} onChange={e=>change('enabled',e.target.checked)}/> Simulate tips</label>
          <label><input type="checkbox" checked={draft.rate.rate_enabled} onChange={e=>change('rate_enabled',e.target.checked)}/> Base rate</label>
        </div>
        <label>Reward mode <select value={draft.mode} onChange={e=>set({...draft,mode:e.target.value})}>
          <option value="both">Both</option><option value="paid">Paid support</option><option value="points">Channel Points only</option></select></label>
        <div className="rateGrid">
          <Numeric label="For every (USD)" price value={draft.rate.unit} change={v=>change('unit',v)}/>
          <Numeric label={copy.add} value={draft.rate.squats} change={v=>change('squats',v)}/>
          <Numeric label={copy.perTip} limit value={draft.rate.per_tip_limit} change={v=>change('per_tip_limit',v)}/>
          <Numeric label={copy.perDay} limit value={draft.rate.daily_limit} change={v=>change('daily_limit',v)}/>
        </div>
        <small>{copy.limitHelp} Resets at midnight Pacific time.</small>
        {draft.bonuses.map((b,i)=><div className="rateGrid bonusLine" key={i}>
          <Numeric label="Bonus every (USD)" price value={b.unit} change={v=>bonus(i,{unit:v})}/>
          <Numeric label="Bonus squats" value={b.reps} change={v=>bonus(i,{reps:v})}/>
          <label><input type="checkbox" checked={b.enabled} onChange={e=>bonus(i,{enabled:e.target.checked})}/> Enabled</label>
          <button type="button" onClick={()=>set({...draft,bonuses:draft.bonuses.filter((_,j)=>j!==i)})}><X/>Remove</button>
        </div>)}
        <button type="button" disabled={draft.bonuses.length>=32} onClick={()=>set({...draft,bonuses:[...draft.bonuses,{unit:'10',reps:5,enabled:true}]})}><Plus/>Add bonus</button>
        <div className="row wrap"><button className="primary">Save local rules</button>
          <button type="button" onClick={()=>{set(null);notify('')}}>Cancel</button></div>
      </fieldset></form>}
    </>}
    <small role="status">{error||message}</small>
  </section>
}
