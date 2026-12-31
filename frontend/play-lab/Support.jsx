import {tipBlock} from './tipLedger.js'
import {preview} from './config.js'
import {useState,useEffect,useRef} from 'react'
import {Heart,Play,Target,Check,Shuffle,Sparkles,Volume2,VolumeX,RotateCcw,X,Crown,ShieldCheck,Clapperboard,Pencil} from 'lucide-react'
import {makeShuffle} from '../src/overlay/daydream.js'
import {ExternalLink} from 'lucide-react'
import {openingGoal,prize,tiers,quote,currency,title,poster,video} from './support.js'
import {useDonations} from './useDonations.js'
import {donations as copy} from '../../static/cloud/resourceProvider/donations.js'

const gallery=tiers.flatMap(tier=>tier.picks.map(id=>({id,min:tier.min})))
const plus=n=>'+'+n.toLocaleString('en-US')
function Player({show,close}){
  const ref=useRef(null),movie=useRef(null)
  const {receipt,clip}=show
  const [current,pick]=useState(clip)
  const [muted,mute]=useState(true)
  const [finished,end]=useState(false)
  const [error,fail]=useState(false)
  const [version,replay]=useState(0)
  const [still,freeze]=useState(()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const won=receipt?.awarded
  const pair=won&&clip&&clip!==prize
  const celebration=won&&current===prize
  const media=current?video(current):null
  function start(id){
    movie.current?.pause()
    pick(id)
    end(false)
    fail(false)
    freeze(false)
    replay(v=>v+1)
  }
  useEffect(()=>{
    const dialog=ref.current
    dialog.showModal()
    return ()=>dialog.close()
  },[])
  useEffect(()=>{
    const el=movie.current
    if(!el) return
    el.volume=media.volume
    if(!still) el.play().catch(e=>{if(e.name!=='AbortError') fail(true)})
    return ()=>el.pause()
  },[version,still,media?.volume])
  return <dialog ref={ref} aria-label="Local animation player" className="panel showcase" onCancel={close}>
    <div className="spread"><h2>{celebration?'Goal reached!':receipt?'Demo tip received':'Tip animations'}</h2>
      <button className="flat" aria-label="Close animation" onClick={close}><X/></button></div>
    {receipt&&<div className="spread ticket"><b>{preview.viewer} · {currency(receipt.quantity)}</b><b>{plus(receipt.added)} squats</b>
      {won&&<span className="row gold"><Crown/>Community goal reached!</span>}</div>}
    {current?<><div className="scene theater">
      <video ref={movie} key={version} playsInline muted={muted} src={media.src} poster={poster(current)}
        onError={()=>fail(true)} onEnded={()=>{if(pair&&current!==prize) start(prize); else end(true)}}/>
      {(finished||still||error)&&<button onClick={()=>start(current)}>{finished?<RotateCcw/>:<Play/>}{error?'Retry':still?'Play':'Replay'}</button>}
    </div>
    <div className="spread nowPlaying"><div><b>{title(current)}</b>
      <small>{error?'Unable to play this clip.':pair&&!celebration?'Up next · '+title(prize):celebration?'Community goal reward':'Local preview · No charge'}</small></div>
      <button aria-label={muted?'Unmute':'Mute'} onClick={()=>mute(!muted)}>{muted?<VolumeX/>:<Volume2/>}</button></div>
    </>:<p>This tip counts toward the goal. No squat alert was triggered.</p>}
    {receipt?<button className="primary wide" onClick={close}>Back to Support</button>:
      <div className="library">{gallery.map(({id,min})=><button key={id} aria-pressed={id===current} onClick={()=>start(id)}>
        <img alt="" src={poster(id)}/><span>{title(id)}<small>{currency(min)}+</small></span></button>)}</div>}
  </dialog>
}

export function Goal({s,act}){
  const goal=s.goal??openingGoal
  const [draft,edit]=useState(null)
  const [playing,celebrate]=useState(false)
  const previous=useRef(goal.last?.now)
  useEffect(()=>{
    if(act && goal.last?.awarded && goal.last.now!==previous.current &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches) celebrate(true)
    if(!goal.last) celebrate(false)
    previous.current=goal.last?.now
  },[goal.last?.now])
  useEffect(()=>edit(null),[s.id,s.round,goal.target,goal.last?.now])
  const reached=goal.raised>=goal.target
  const remaining=(Math.round(goal.target*100)-Math.round(goal.raised*100))/100
  return <section className="panel goal" aria-label="Donation goal">
    <div className={'goalArt'+(playing?' celebrate':'')}>{playing?
      <video muted autoPlay playsInline src={video(prize).src} onError={()=>celebrate(false)} onEnded={()=>celebrate(false)}/>:
      <img src={poster(prize)} alt=""/>}</div>
    <h2 className="row"><Target/>Donation goal
      {act&&!goal.last&&<button aria-label="Edit donation goal" className="inlineEdit" onClick={()=>edit(draft===null?String(goal.target):null)}><Pencil/></button>}</h2>
    <div className="goalTotal"><strong>{currency(goal.raised)}</strong> / {currency(goal.target)}</div>
    <div className="meter" role="progressbar" aria-label="Community tips" aria-valuenow={Math.min(goal.raised,goal.target)} aria-valuemin="0" aria-valuemax={goal.target}>
      <div style={{width:Math.min(100,goal.raised/goal.target*100)+'%'}}/></div>
    <div className="row unlock" aria-live="polite">{reached?<Check/>:<Crown/>}
      {reached?title(prize)+' unlocked!':currency(remaining)+' to unlock '+title(prize)}</div>
    {act&&draft!==null&&<form onSubmit={async e=>{
      e.preventDefault()
      if(await act('goal',Number(draft))) edit(null)
    }}>
      <input aria-label="New goal in USD" type="number" min={Math.floor(goal.raised)+1} max="1000000" required autoFocus
        value={draft} onChange={e=>edit(e.target.value)}/>
      <button>Set goal</button>
      <small>Whole USD · Set before the first tip</small>
    </form>}
  </section>
}

export function Support({s,act}){
  const {settings,error,publish}=useDonations(s.id)
  const [draft,select]=useState(String(tiers[1]?.min??tiers[0].min)),[show,display]=useState(null),[pending,wait]=useState(false)
  const busy=useRef(false)
  const [shuffle]=useState(()=>makeShuffle())
  const retry=s.pendingTip
  const amount=retry?.amount??draft
  const selection=quote(amount,settings)
  const pause=tipBlock(s)||(retry?'':!settings?'Waiting for rules':
    selection?.blocked?'Tips paused':selection?.tooLarge?'Amount too high':'')
  const watch=id=>display({clip:id})
  const sample=tier=>watch(tier.picks.length>1?shuffle(tier.picks):tier.picks[0])
  async function simulate(){
    if(!selection||pause||busy.current) return
    busy.current=true
    wait(true)
    try{
      const updated=await act('tip',{amount,revision:settings?.revision})
      if(updated){
        publish(updated.settings)
        const receipt=updated.goal.last
        display({clip:receipt.clip||(receipt.awarded?prize:null),receipt})
      }
    } finally {
      busy.current=false
      wait(false)
    }
  }
  return <div className="columns support">
    <section className="panel tip">
      <div className="spread">
        <h2 className="row"><Heart fill="currentColor"/>Choose a tip</h2>
        <button className="flat" onClick={()=>watch(selection?.tier.picks[0]??gallery[0].id)}><Clapperboard/>All {gallery.length} animations</button>
      </div>
      <div className="offers">{tiers.map(tier=>{
        const {added}=quote(tier.min,settings)
        const active=tier===selection?.tier, group=tier.picks.length>1
        const label=group?'Sub shuffle':title(tier.picks[0])
        return <div className={'offer '+tier.tone} data-active={active} key={tier.min}>
          <button disabled={!!retry} aria-pressed={active} onClick={()=>select(String(tier.min))}>
            <span className="poster"><img src={poster(tier.picks[0])} alt=""/></span>
            <strong>{currency(tier.min)}</strong>
            <span className="reps">{added==null?'—':plus(added)+' '+copy.squatUnit(added)}</span>
          </button>
          <button className="listen" aria-label={'Preview '+label} onClick={()=>sample(tier)}>
            {group?<Shuffle/>:<Play fill="currentColor"/>}{label}</button>
        </div>
      })}</div>
      <div className="tipActions"><label><span>$</span>
        <input aria-label="Tip amount in USD" inputMode="decimal" readOnly={!!retry} value={amount} onChange={e=>select(e.target.value)} aria-invalid={!selection}/>
        <small>USD</small></label>
        <button className="primary" disabled={!selection||!!pause||pending} onClick={simulate}>
          {pause||(retry?'Retry tip':!selection?'Enter an amount':'Simulate tip · '+plus(selection.added)+' '+copy.squatUnit(selection.added))}</button></div>
      <small className="row" aria-live="polite"><ShieldCheck/>{error||(retry?'Checking the original tip only. No second charge.':!settings?'Loading local rules…':!selection?'Enter '+currency(tiers[0].min)+' to '+currency(preview.support.maximum)+' with up to two decimal places.':
        selection.tooLarge?'This amount exceeds the event limit. Try a smaller tip.':
        selection.blocked?'Local tips are paused in Donations.':'No charge · '+copy.summary(settings.rate,true)+' · '+copy.breakdown(selection))}</small>
      {settings&&<div className="realTip"><small>Real tip page · Enter the amount on Streamlabs. This preview can’t track real payments.</small>
        <a className="button" href={settings.url} target="_blank" rel="noopener noreferrer">Open Streamlabs <ExternalLink/></a></div>}
    </section>
    <div className="goalStack">
      <Goal s={s}/>
      <div className="panel featured">
        <h2 className="row"><Sparkles/>Exclusive alerts</h2>
        <p>Pick a tip to see its animation. The whole channel celebrates when the goal is reached.</p>
        <button className="wide" disabled={!selection} onClick={()=>sample(selection.tier)}><Play/>
          {selection?.tier.picks.length>1?'Preview the shuffle':'Preview '+(selection?title(selection.tier.picks[0]):'animation')}</button>
      </div>
    </div>
    {show&&<Player show={show} close={()=>display(null)}/>}
  </div>
}
