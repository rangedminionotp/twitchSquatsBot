import {useState} from 'react'
import {ArrowUpRight,CheckCircle2,Dumbbell,History,Layers,Radio,RefreshCw,Search,Trophy,Users,Zap} from 'lucide-react'
import {ChannelBanner,LiveHeader,viewerPages} from '../src/duo/Channel.jsx'
import {Earn,Wallet,Spend,Join,ExercisePicker} from '../src/duo/PlayPanels.jsx'
import {mascot} from '../../static/cloud/mascot.js'
import {rules,moves,shop,preview} from './config.js'
import {blocked,reflectBlock} from './game.js'
import {Support,Goal} from './Support.jsx'
import {DonationRules} from './DonationRules.jsx'
import {contributed,prize,poster} from './support.js'
import {Coin,Cat} from './art.jsx'

const {features,channel,viewer,cloud}=preview
export const viewerNav=viewerPages({play:'#play',board:'#board',activity:'#activity',support:features.support&&'#support'})
export const hostNav=[
  ['host','Live control',Radio,'#host'],['top','Leaderboard',Trophy,'#top'],
  ['history','History',History,'#history'],['studio','Overlay Studio',Layers,cloud+'/preview/streamlabs'],

]
const avatar=<img className="avatar" src={mascot.viewerAvatar} alt=""/>
const signed=n=>n>0?'+'+n:String(n)
export function Rows({records,empty}){
  return records.length?records.map(({label,amount,now},i)=><div className="spread record" key={i}>
    <div><b>{label}</b><small>{new Date(now).toLocaleString()}</small></div><strong>{signed(amount)}</strong></div>):<p>{empty}</p>
}
function options(s,challenge=false){
  return Object.entries(moves).map(([id,m])=>{
    const partial=challenge?0:s.remainder[id]
    const reps=rules.target*m.rate-partial
    const gain=Math.min(rules.daily-s.earned,Math.floor((reps+s.remainder[id])/m.rate))
    return {id,name:m.name,reps,reward:!challenge&&<span className="row"><Coin/>+{gain}</span>,
      art:<span className="field" style={{backgroundImage:'url(/art/'+m.landscape+'.svg)'}}>
        {m.pose?<img className="athlete" alt="" src={'/art/'+m.pose+'.svg'}/>:<Cat kind="lift"/>}
      </span>}
  })
}
function Banner({s,title,description,artwork}){
  return <ChannelBanner channel={channel} status="Preview" avatar={mascot.viewerAvatar}
    title={title} description={description} artwork={artwork}>
    <div className="duo-total"><Dumbbell/><strong>{s.owed.toLocaleString()}</strong> squats owed by @{channel}</div>
  </ChannelBanner>
}

export function Viewer({s,act,open}){
  return <>
    <Banner s={s} title="Play with chat" artwork={<img src="/art/wallet.svg" alt=""/>}
      description="Earn coins by moving. Help the streamer or give them more squats."/>
    <div className="play-layout">
      {features.wallet&&<>
        <Earn options={options(s)} paused={s.paused} allowance={rules.daily-s.earned}
          onStart={key=>act('start',key)} onHelp={()=>open('help')}/>
        <Wallet coin={<Coin/>} balance={s.coins} earned={s.earned} daily={rules.daily} onHistory={()=>open('history')}/>
        <Spend coin={<Coin/>} rewards={Object.entries(shop).map(([id,item])=>({id,...item,reason:blocked(s,id)}))} review={open}/>
      </>}
      {features.revenge&&<Join art={<Cat kind="devil"/>} joined={s.joined} paused={s.paused} reason={reflectBlock(s)} toggle={()=>act('join')}/>}
      <section className="panel recent"><h2>Your activity</h2><Rows records={s.history.slice(0,3)} empty="Complete your first exercise to earn coins."/></section>
    </div>
  </>
}
export function Tips({s,act}){
  return <><Banner s={s} title={'Support @'+channel} artwork={<img alt="" src={poster(prize)}/>}
    description="Preview a tip, explore the animations and help reach the goal."/>
    <Support key={s.id+s.round} s={s} act={act}/></>
}

export function Board({s,role}){
  const host=['history','top'].includes(role)
  const activity=['history','activity'].includes(role)
  const [feed,setFeed]=useState(false),[search,find]=useState('')
  const n=feed?s.forgiven:contributed(s)
  const title=activity?(host?'History':'Activity'):'Leaderboard'
  return <><Banner s={s} title={title} artwork={<Cat kind={activity?'activity':feed?'feed':'top'}/>}/>
    <section className="panel"><div className="spread"><h2>{title} · Round {s.round}</h2>
      {host&&<a className="row footlink" href={cloud+'/preview/'+(activity?'history':'leaderboard')}>Open full {title.toLowerCase()} in test account <ArrowUpRight/></a>}</div>
      {activity?<Rows records={s.feed} empty="Redeem a reward or complete a streamer set to see activity."/>:<>
        <div className="spread tabs"><div className="row">{['Top Challengers','Top Feeders'].map((label,i)=>
          <button key={label} aria-pressed={feed===!!i} onClick={()=>setFeed(!!i)}>{label}</button>)}</div>
          <input aria-label="Find a viewer" placeholder="Find a viewer" value={search} onChange={e=>find(e.target.value)}/></div>
        {n&&viewer.toLowerCase().includes(search.trim().toLowerCase())?<details><summary className="spread record"><span className="row">1 {avatar} {viewer}</span><b>{feed?'−':'+'}{n}</b></summary>
          <Rows records={s.feed.filter(r=>feed?r.amount<0&&r.label!=='Streamer workout':r.amount>0)}/></details>:
          <p>{search?'No matching viewers.':'No contributions this round yet.'}</p>}</>}
    </section></>
}

function StreamerSet({s,act}){
  const reps=s.hostReps??0
  const done=reps%rules.setSize
  return <section className="panel demo-set"><div className="spread"><h2>Current set</h2><span className="badge">Local only</span></div>
    <div className="spread"><div className="row"><strong className="ef-count">{done}</strong><span className="ef-goal">/ {rules.setSize}</span></div>
      <Cat kind="lift"/></div>
    <div className="meter"><div style={{width:done/rules.setSize*100+'%'}}/></div>
    <p>Each local rep clears one preview squat and earns one energy.</p>
    <button disabled={!s.owed} className="primary wide" onClick={()=>act('hostRep')}><Dumbbell/>Log 1 squat</button>
    <button disabled={!s.owed} className="flat wide" onClick={()=>act('hostSet')}>Simulate {Math.min(s.owed,rules.cost)} squats</button>
    <a className="row footlink" href={cloud+'/preview/settings'}>Account settings <ArrowUpRight/></a>
    <a className="row footlink" href={cloud+'/preview/live'}>Full controls in isolated test account <ArrowUpRight/></a>
  </section>
}
function Revenge({s,act,now}){
  const [chosen,pick]=useState(null),[query,find]=useState(''),[move,select]=useState(Object.keys(moves)[0])
  const [sending,setSending]=useState(false)
  const wait=Math.max(0,Math.ceil((s.nextInvite-now)/1000))
  const visible=s.joined&&viewer.toLowerCase().includes(query.trim().toLowerCase())
  const pending=s.invite||s.workout?.challenge
  const selected=pending||visible&&chosen===viewer
  const reason=s.paused?'Play paused':sending?'Sending…':s.workout?'Viewer working out':wait?'Wait '+wait+'s':
    !selected?'Select a viewer':s.energy<rules.cost?'Need more energy':''
  const reserved=s.invite?rules.cost:0
  const risk=reflectBlock(s)
  async function send(){
    if(reason||pending) return
    setSending(true)
    try {await act('invite',move)} finally {setSending(false)}
  }
  return <>
    <section className="panel charge"><Cat kind="devil"/><div><h2>Revenge Mode</h2>
      <p>Earn energy by doing squats. Challenge viewers who joined this round.</p></div>
      <div><div className="spread gold"><b className="row"><Zap/>{s.energy-reserved} energy</b><small>{reserved?reserved+' reserved':rules.cost+' per challenge'}</small></div>
        <div className="meter"><div style={{width:Math.min(100,100*(s.energy-reserved)/rules.cost)+'%'}}/></div></div>
    </section>
    <section className="panel volunteers">
      <div className="spread"><h2>Choose a viewer</h2><span className="green row"><Users/>{+s.joined} opted in</span></div>
      <label className="row"><Search/><input placeholder="Find a viewer" aria-label="Find a viewer" value={query} onChange={e=>{find(e.target.value);pick(null)}}/></label>
      {!s.joined?<div className="empty"><Cat kind="caught"/><b>No volunteers yet</b><a className="button" href="#play">Join in Viewer mode</a></div>:
        !visible?<p>No matching viewers.</p>:<button className="target wide" aria-pressed={!!selected} disabled={!!pending} onClick={()=>pick(selected?null:viewer)}>
          {avatar}{viewer}<small>{signed(contributed(s))} added · {s.forgiven?'−'+s.forgiven:0} forgiven</small>{selected&&<CheckCircle2/>}</button>}
      <a href="#play" target="_blank" rel="noopener" className="row footlink">Open Viewer in another tab <ArrowUpRight/></a>
    </section>
    <section className="panel challenge">
      <h2>{s.invite?'Invitation sent':pending?'Challenge in progress':selected?'Challenge '+viewer:'Send a challenge'}</h2>
      <ExercisePicker compact disabled={!!pending} options={options(s,true)} selected={s.invite?.move??s.workout?.key??move} onSelect={select}/>
      <small>The viewer can switch exercises. Each challenge costs {rules.cost} energy.</small>
      <div className="notice"><b className="row"><RefreshCw/>{risk||'Reflect available'}</b>
        <p>{risk?'The viewer can accept or skip.':'The viewer can send '+rules.target+' squats back to you.'}</p></div>
      {pending?<a className="button primary wide" href="#play">View as {viewer} {s.invite&&'· '+Math.ceil((s.invite.until-now)/1000)+'s'}</a>:
        <button className="wide primary" disabled={!!reason} onClick={send}>{reason||'Send challenge'}</button>}
      {s.invite&&<button className="flat wide" onClick={()=>act('skip')}>Cancel invitation</button>}
    </section>
  </>
}
export function Host({s,act,now,open,role}){
  const revenge=role==='revenge'
  return <><LiveHeader channel={channel} status="Preview" avatar={mascot.viewerAvatar} owed={s.owed} completed={s.hostReps??0}
    tabs={features.revenge&&{live:'#host',revenge:'#revenge',active:revenge}}/>
    <div className="pair hostArea">
      {revenge?<Revenge key={s.round+':'+s.joined} {...{s,act,now}}/>:<><StreamerSet {...{s,act}}/><div className="stack"><Goal {...{s,act}}/><DonationRules key={s.id} id={s.id}/></div></>}
      <section className="panel round"><div className="spread"><h2>Round {s.round}</h2><button className="flat" onClick={()=>open('round')}>New round</button></div>
        <p>Paw Coins &amp; Reflect · {s.added} / {rules.limit} added · {s.forgiven} / {rules.limit} forgiven</p>
        <div className="row wrap"><button onClick={()=>act('pausePlay')}>{s.paused?'Resume Play':'Pause Play'}</button>
        <button aria-pressed={s.helpOnly} onClick={()=>act('helpOnly')}>{s.helpOnly&&'✓ '}Help only</button></div></section>
    </div></>
}
