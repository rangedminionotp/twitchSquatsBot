import {exportSave,storageError} from './localSession.js'
import {hasResult} from './revenge.js'
import {useState,useEffect,useRef} from 'react'
import {createRoot} from 'react-dom/client'
import {ArrowRight,Radio,RotateCcw,Monitor,Play,Eye,X,Pause,Camera,ShieldCheck,Zap,RefreshCw,Clock} from 'lucide-react'
import {ChannelNav} from '../src/duo/Channel.jsx'
import {viewerNav,hostNav,Host,Viewer,Tips,Board,Rows} from './screens.jsx'
import {preview} from './config.js'
import {mascot} from '../../static/cloud/mascot.js'
import {rules,moves,shop,blocked,reflectBlock,remaining} from './game.js'
import {useLab} from './store.js'
import {startTracking} from './motion.js'
import {Coin,Cat,Buddy,Field} from './art.jsx'

const fmt=n=>n.toLocaleString('en-US')
const seconds=ms=>Math.max(0,Math.ceil(ms/1000))
const avatar=<img className="avatar" src={mascot.viewerAvatar} alt=""/>
function Topbar({role,open}){
  const host=['host','revenge','top','history'].includes(role)
  return <ChannelNav pages={host?hostNav:viewerNav} current={role==='revenge'?'host':role}>
    <span className="preview-label"><Monitor/>Preview as</span>
    <div className="roles">{[['play','Viewer'],['host','Streamer']].map(([key,name])=>
      <a key={key} href={'#'+key} aria-current={host===(key==='host')?'true':undefined}>{name}</a>)}</div>
    <button className="flat" aria-label="Reset local demo" title="Reset local demo" onClick={()=>open('reset')}><RotateCcw/></button>
  </ChannelNav>
}
function Home(){
  return <section className="home"><h1 className="ef-title">How do you want to play?</h1><p>One channel, two perspectives. Switch sides anytime.</p>
    <div className="pair">{[['play','Viewer',Eye,'Earn Paw Coins and give the streamer a challenge.'],['host','Streamer',Radio,'Spend your energy and challenge chat right back.']].map(([id,name,Icon,desc])=>
      <a key={id} className="panel mode" href={'#'+id}><div className={'scene '+id}>{id==='play'?<Buddy pose="coin"/>:<Cat kind="devil"/>}</div>
        <section><h2><Icon/>{name}<ArrowRight/></h2><p>{desc}</p></section></a>)}</div>
    <p className="row center"><ShieldCheck/>Local demo only. No Twitch, live sync or real balance changes.</p></section>
}
function Meter({n,max,split=false}){
  return <div className={'meter'+(split?' split':'')}><div style={{width:Math.min(100,n/max*100)+'%'}}/></div>
}
function Choose({id,pick}){
  return <select aria-label="Challenge exercise" value={id} onChange={e=>pick(e.target.value)}>{Object.entries(moves).map(([k,m])=>
    <option value={k} key={k}>{m.name}</option>)}</select>
}
function Invitation({s,act,now}){
  const [id,pick]=useState(s.invite.move??Object.keys(moves)[0])
  return <section className="panel invite"><div className="scene"><Cat kind="caught"/></div><div className="stack">
    <div className="spread gold"><b className="row"><Zap/>REVENGE MODE</b>{Math.min(rules.inviteMs/1000,seconds(s.invite.until-now))}s</div>
    <h1 className="ef-title">You’ve been caught!</h1><p>@{preview.channel} challenged you to</p>
    <div className="spread"><strong>{rules.target*moves[id].rate} reps</strong><Choose id={id} pick={pick}/></div>
    <small>Earn up to {Math.min(rules.target,rules.daily-s.earned)} Paw Coins. Skip for free.</small>
    <button className="primary" onClick={()=>act('accept',id)}>Accept challenge</button>
    <button disabled={!!reflectBlock(s)} onClick={()=>act('reflect')}><RefreshCw/>{reflectBlock(s)||'Reflect · Send '+rules.target+' squats back'}</button>
    <div className="spread"><button className="flat" onClick={()=>act('skip')}>Skip</button><button className="flat" onClick={()=>act('leave')}>Leave round</button></div>
  </div></section>
}
function Workout({s,act,now}){
  const w=s.workout, m=moves[w.key], left=remaining(w), [tracking,toggle]=useState(false),[status,report]=useState('')
  const goal=w.goal??rules.target*m.rate
  const rep=useRef()
  rep.current=()=>act('rep',w.key,1)
  useEffect(()=>{
    if(!tracking||w.paused){toggle(false);return}
    report('Starting camera…')
    const stop=startTracking(w.key,report,()=>rep.current())
    const hide=()=>{stop();toggle(false)}
    document.addEventListener('visibilitychange',hide)
    window.addEventListener('pagehide',hide)
    return ()=>{stop();document.removeEventListener('visibilitychange',hide);window.removeEventListener('pagehide',hide)}
  },[tracking,w.paused,w.key])
  const time=Math.floor((w.elapsed+(w.paused?0:Math.max(0,now-w.start)))/1000)
  return <><div className="spread workoutHead"><div><span className="identity">{avatar} @{preview.channel}</span><h1 className="ef-title">{w.challenge?left+' more to unlock!':m.name}</h1></div><span className="row"><Clock/>{Math.floor(time/60)}m {time%60}s</span></div>
    <div className="columns"><section className="panel stage"><Field id={w.key} moving={!w.paused}/><h2>{w.paused?'Paused':'Follow the cat'}</h2><p>{m.hint}</p>
    <div className="row center wrap"><button disabled={w.paused} onClick={()=>toggle(!tracking)}><Camera/>{tracking?'Stop camera':'Use camera'}</button>
      <small role="status">{tracking?status:'Optional · Video stays on this device'}</small></div></section>
    <aside className="panel stack"><div className="spread"><h2>This session</h2><small>{w.paused?'Paused':tracking?'Camera':'Simulation'}</small></div>
      <div><span className="big">{w.reps}</span> {w.reps===1?'rep':'reps'}</div>
      {!w.challenge&&<div><small>{w.reps>=goal?'Goal reached':'Goal · '+goal+' reps'}</small>
        <Meter n={w.reps} max={goal}/></div>}
      {w.challenge&&<><div className="spread"><Choose id={w.key} pick={k=>act('switch',k)}/><b>{w.groups} / {rules.target} groups</b></div>
        <Meter split n={w.groups+w.partial[w.key]/m.rate} max={rules.target}/></>}
      <div className="notice"><div className="spread"><b>Paw Coins earned</b><b className="row gold"><Coin/>+{w.gain}</b></div>
      <Meter n={s.earned===rules.daily?m.rate:s.remainder[w.key]} max={m.rate}/><small>{s.earned===rules.daily?'Daily limit reached':(m.rate-s.remainder[w.key])+' more for your next coin'}</small></div>
      <div className="spread">Wallet balance <b>{s.coins} {s.coins===1?'Paw Coin':'Paw Coins'}</b></div>
      {!tracking&&<div className="sim">{rules.repSteps.map(n=><button key={n} disabled={w.paused || (w.challenge&&n>left)} onClick={()=>act('rep',w.key,n)}>+{n} rep{n>1?'s':''}</button>)}</div>}
      <button className="primary" disabled={s.paused} onClick={()=>act('pause')}>{w.paused?<><Play/>Resume</>:<><Pause/>Pause</>}</button>
      <button onClick={()=>act('finish')}>{w.challenge?'Exit challenge':'Finish session'}</button>
    </aside></div></>
}
function Result({s,act,role}){
  const r=s.result, mirror=r.kind==='reflected'
  return <section className={'panel result '+r.kind}><div className="scene"><Cat kind={mirror?'reflected':'win'}/></div>
    <h1 className="ef-title">{mirror?'REFLECTED!':'Challenge cleared!'}</h1>
    <p>{mirror?preview.viewer+' sent '+rules.target+' squats back to @'+preview.channel+'.':preview.viewer+' completed @'+preview.channel+'’s challenge.'}</p>
    <div className="notice spread">{mirror?<><strong>+{rules.target} squats</strong>{fmt(r.owed)} owed</>:<><strong>{r.reps} reps</strong>{role==='play'&&<b className="gold">+{r.gain} Paw Coins</b>}</>}</div>
    <button className="primary wide" onClick={()=>act('dismiss',role)}>{['host','revenge'].includes(role)?'Back to Streamer':'Back to Play'}</button></section>
}
function Modal({s,act,modal,open}){
  const ref=useRef()
  const [clip,setClip]=useState(null)
  useEffect(()=>{ref.current.showModal()},[])
  const item=shop[modal],close=()=>open('')
  async function buy(){
    if(await act('buy',modal)) {setClip(item.clip);open(item.clip?'video':'receipt')}
    else close()
  }
  return <dialog aria-labelledby="dialogHeading" className="panel" ref={ref} onCancel={close}>
    <div className="spread"><h2 id="dialogHeading">{item?.name||({help:'How to play',history:'Wallet history',reset:'Reset local demo?',round:'Start another round?',video:Object.values(shop).find(item=>item.clip===clip)?.name,receipt:'Reward redeemed'})[modal]}</h2><button aria-label="Close" className="flat" onClick={close}><X/></button></div>
    {item&&<><div className="redemption"><img src={item.icon} alt=""/><b>{item.hint}</b></div>
      <div className="spread"><span>Cost</span><strong className="gold">{item.price} Paw Coins</strong></div>
      <div className="spread"><span>Current balance</span><b>{s.coins}</b></div><p>{blocked(s,modal)||('You’ll have '+(s.coins-item.price)+' coins left.')}</p>
      <button className="primary wide" disabled={!!blocked(s,modal)} onClick={buy}>Spend {item.price} coins</button></>}
    {modal==='help'&&<><p>Visit Support to simulate a tip to preview the alert and add to the shared goal. No money changes hands. Tips have a separate balance from Paw Coins.</p><p>Pick a move and use the rep buttons or your camera. Earn up to {rules.daily} demo coins a day. Each exercise keeps its own progress.</p><p>Spend them here to add or forgive squats, or play an animation. Each round allows {rules.limit} added and {rules.limit} forgiven.</p><p>Join Revenge Mode, switch to Streamer and send a challenge. Switch back to accept, skip or reflect once per round.</p></>}
    {modal==='history'&&<Rows records={s.history} empty="Finish a move to earn your first coin."/>}
    {modal==='receipt'&&<p>{s.history[0]?.label} · {s.coins} coins left · {fmt(s.owed)} squats owed</p>}
    {modal==='video'&&<video muted autoPlay playsInline controls src={clip}/>}
    {['reset','round'].includes(modal)&&<><p>{modal==='reset'?'Reset local Donations rules and demo progress in all tabs.':'Clear the donation goal, challenge, round limits, energy and opt-ins. Keep your wallet, demo debt and daily tip usage.'}</p>
      <button className="primary wide" onClick={()=>{act(modal);close()}}>{modal==='reset'?'Reset demo':'Start new round'}</button></>}
  </dialog>
}
const screens={home:Home,result:Result,host:Host,invite:Invitation,workout:Workout,play:Viewer,
  board:Board,top:Board,activity:Board,history:Board,
  ...(preview.features.revenge?{revenge:Host}:{}),...(preview.features.support?{support:Tips}:{})}
const route=()=>{
  const page=location.hash.slice(1)
  return Object.hasOwn(screens,page)&&!['invite','workout','result'].includes(page)?page:'play'
}
function App(){
  const lab=useLab(), {s,act,error,warn}=lab
  const [role,setRole]=useState(route),[modal,open]=useState('')
  useEffect(()=>{
    const change=()=>{setRole(route());open('')}
    window.addEventListener('hashchange',change)
    return ()=>window.removeEventListener('hashchange',change)
  },[])
  const mode=!s?'loading':hasResult(s,role)&&['play','host','revenge'].includes(role)?'result':
    role!=='play'?role:s.invite?'invite':s.workout?'workout':'play'
  useEffect(()=>{window.scrollTo(0,0);open('')},[mode,s?.id,s?.round,role])
  const Screen=screens[mode]
  return <><Topbar role={role} open={open}/><main>
    {error&&<button className="wide" onClick={()=>s?warn(''):location.reload()}>{error} <X/></button>}
    {!s&&error&&<button onClick={()=>{try{exportSave()}catch(e){warn(storageError(e))}}}>Export local save</button>}
    {!s&&!error&&<p role="status">Loading your local session…</p>}
    {Screen&&<Screen key={s.id} {...lab} role={role} open={open}/>}
    {modal&&(s||modal==='reset')&&<Modal {...lab} modal={modal} open={open}/>}
  </main></>
}
createRoot(document.getElementById('root')).render(<App/>)




