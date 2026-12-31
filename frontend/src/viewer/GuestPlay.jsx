import {useEffect, useRef, useState} from 'react';
import {Coins, Search, Play, UserRound, ChevronDown, ChevronRight} from 'lucide-react';
import {ExercisePicker, Spend, Join} from '../duo/PlayPanels.jsx';
import {mascot} from '../../../static/cloud/mascot.js';
import {practiceMoves, practice, gallery, verifiedMoves} from '../../../static/cloud/welcome.js';
import {loginLink, reviewStatus, playSquats, pawCoins, shortfall} from './entry.js';

const moves = practiceMoves.map(m => ({...m, art:<img alt="" src={m.image}/>}));
const coin = <Coins aria-hidden="true"/>;

export function ViewerAccount({data, invoke, tab, move, term}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef(null);
  const [supportPrompt, setSupportPrompt] = useState(false);
  const admin = data.role==='admin';
  if (!data.signedIn) return <><span>{data.guest?'Guest':data.error?'Unavailable':'Checking…'}</span>
    {tab==='support' ? <>
      <button className="quiet" onClick={()=>setSupportPrompt(true)}>Log in with Twitch</button>
      {supportPrompt && <GuestModal close={()=>setSupportPrompt(false)}>
        <h2 id="guest-heading">Support @{data.community.channel}</h2>
        <p>Sign in and return here. No payment will be made. You can also browse tips as a guest.</p>
        <a href={loginLink(data.community.channel,tab,move)}>Continue with Twitch</a>
      </GuestModal>}
    </> : <a href={loginLink(tab==='discover'?null:data.community?.channel,tab,move,null,null,term)}>Log in with Twitch</a>}</>;
  return <div className="viewer-menu" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget)) setOpen(false);}}
    onKeyDown={e=>{if(e.key==='Escape'){setOpen(false);trigger.current.focus();}}}>
    <button ref={trigger} className="quiet" aria-expanded={open} onClick={()=>setOpen(!open)}>
      <UserRound size={18}/><span>@{data.user.login}</span><ChevronDown size={16}/>
    </button>
    {open && <div onClick={()=>setOpen(false)}>
      <a href="/viewer#discover">Find a streamer</a>
      <a href={admin?'/':'/auth/twitch?flow=welcome&next=/'}>Open streamer dashboard</a>
      <a href={admin?'/dashboard/settings':'/auth/twitch?flow=welcome&next=/dashboard/settings'}>Account settings</a>
      <button className="quiet" disabled={data.busy || data.sending} onClick={()=>invoke('logout')}>Log out</button>
    </div>}
  </div>;
}

export function Discovery({channel, error, retry, term, set}) {
  const matches = channel && channel.toLowerCase().includes(term.trim().replace(/^@/,'').toLowerCase());
  return <section className="discovery">
    <img src="/assets/welcome-coin.svg" alt=""/>
    <h1 className="ef-title">Find a streamer</h1>
    <p>Explore public channels or use a streamer’s invitation link.</p>
    <label><Search/><input type="search" placeholder="Search by Twitch username" aria-label="Find a streamer" value={term} onChange={e=>set(e.target.value)}/></label>
    {matches ? <a className="channel-result" href={'/play/'+encodeURIComponent(channel)}>
      <strong>@{channel}</strong><span>Visit channel →</span></a> :
      <p role="status">{error?'No channel available right now.':channel?'No matching public channels.':'Loading channels…'}
        {error && <button className="quiet" onClick={retry}>Retry</button>}</p>}
    <a href="/">Back home</a>
  </section>;
}

export function GuestModal({children, close, cancel='Maybe later', image='/assets/welcome-coin.svg'}) {
  const ref = useRef(null);
  useEffect(()=>{
    const dialog=ref.current;
    const previous = document.activeElement;
    dialog.showModal();
    return ()=>{
      dialog.close();
      if (previous?.isConnected) previous.focus();
    };
  },[]);
  return <dialog className="guest-modal" ref={ref} aria-labelledby="guest-heading" onCancel={e=>{e.preventDefault(); close();}}>
    <img src={image} alt=""/>
    {children}
    <button className="later" onClick={close}>{cancel}</button>
  </dialog>;
}

const guideKey = 'exerfries.play.guideCollapsed';

export function PlayGuide() {
  const [expanded, set] = useState(()=>{
    try { return localStorage.getItem(guideKey)!=='yes'; } catch { return true; }
  });
  function toggle() {
    set(!expanded);
    try { localStorage.setItem(guideKey,expanded?'yes':'no'); } catch { /* Optional preference. */ }
  }
  const steps = [
    ['Move','Complete verified '+verifiedMoves+'.',mascot.lift.ready],
    ['Earn','Collect Paw Coins.','/assets/welcome-coin.svg'],
    ['Play','Challenge your streamer or help them out.','/assets/welcome-still.webp'],
  ];
  return <section className="play-guide">
    <button aria-controls="play-steps" aria-expanded={expanded} onClick={toggle}>How it works <ChevronDown size={16}/></button>
    <ol id="play-steps" hidden={!expanded}>{steps.map(([title,detail,src],i)=>
      <li key={title}><img alt="" src={src}/><div><b><span>0{i+1}</span> {title}</b><small>{detail}</small></div>
        {i<steps.length-1 && <ChevronRight size={16}/>}</li>)}</ol>
  </section>;
}

export const isolation = 'Play rewards only affect this game. The streamer’s live squat balance stays unchanged.';

function RewardEffect({item, channel}) {
  if (item.clip) return <p>Play this animation on your screen in @{channel}’s channel.</p>;
  const amount = playSquats(Math.abs(item.change));
  return <p>{item.change>0?'Give @'+channel+' '+amount+' to do.':'Take '+amount+' off @'+channel+'’s Play balance.'}</p>;
}

function LoginPrompt({prompt,channel,move,round,enabled,close}) {
  const {kind,item} = prompt;
  const join = kind==='join';
  const title = item?.name || (join?'Join Revenge Mode':enabled?'Earn Paw Coins':'Play with chat');
  return <GuestModal close={close} image={join?'/assets/welcome-still.webp':undefined}>
    <h2 id="guest-heading">{title}</h2>
    {item ? <>
      <RewardEffect item={item} channel={channel}/>
      <div className="price-tag">{coin} {pawCoins(item.price)}</div>
      <p>Sign in to review your redemption.<br/>No coins will be spent yet.</p>
    </> : join ? <p>Volunteer for @{channel}’s challenge in round {round}. You’ll confirm after signing in.</p>
      : <p>Sign in to complete verified {verifiedMoves} with @{channel}. Your camera stays off until you start it.</p>}
    <a href={loginLink(channel,'play',move.id,prompt,round)}>Continue with Twitch</a>
  </GuestModal>;
}

export function Review({review,game,close,channel,start,unavailable}) {
  const {data,act,busy} = game;
  const joining = review.kind==='join';
  const item = data.rewards.find(r => r.id===review.id);
  const blocked = reviewStatus(review,data);
  const missing = !joining && review.round===data.round && review.price===item?.price && shortfall(item,data);
  const funded = !joining && !blocked;
  return <GuestModal close={close} cancel={funded?'Cancel':'Maybe later'} image={joining?'/assets/welcome-still.webp':undefined}>
    <h2 id="guest-heading">{missing ? 'You’re '+missing.toLocaleString()+(missing===1?' coin':' coins')+' short!' :
      joining?'Join this round?':item?.name || 'Review reward'}</h2>
    {missing ? <>
      <p>{item.name} · @{channel}</p>
      <div className="price-tag">{coin} {data.coins.toLocaleString()} / {pawCoins(item.price)}</div>
      <progress aria-label="Coins saved" value={data.coins} max={item.price}/>
      <p>{unavailable || 'Earn Paw Coins by completing verified '+verifiedMoves+'.'}</p>
      {!unavailable && <button disabled={busy} onClick={start}>Start earning coins</button>}
    </> : funded ? <>
      <RewardEffect item={item} channel={channel}/>
      <dl className="costs">
        <div><dt>Cost</dt><dd>{pawCoins(item.price)}</dd></div>
        <div><dt>Your balance</dt><dd>{pawCoins(data.coins)}</dd></div>
        <div><dt>After redemption</dt><dd>{pawCoins(data.coins-item.price)}</dd></div>
      </dl>
    </> : <p role="status">{blocked || 'Let @'+channel+' challenge you in round '+data.round+'?'}</p>}
    {game.unavailable && <p role="alert">Waiting for current prices and availability.</p>}
    <button hidden={!!missing} disabled={busy || !!blocked} onClick={()=>{close(); void act(joining?'join':'redeem',joining?'':item.id);}}>
      {joining?'Confirm join':'Confirm redemption'}
    </button>
  </GuestModal>;
}

export function Kittens() {
  const root = useRef(null);
  useEffect(()=>gallery(root.current),[]);
  return <section className="panel"><h2>Meet the kittens</h2><small>Local previews · Starts muted</small>
    <div ref={root} className="kitten-grid"/></section>;
}

export function PublicRules({rates}) {
  if (!rates?.length) return null;
  const labels = {sub:'subs',gift:'gift subs',bits:'Bits',bits_bundle:'Bits at once',reward:'redemptions',fries:'feeds'};
  return <section className="panel"><h2>Reward rules</h2><p>Base rates · Bonuses and limits may apply.</p>
    {rates.map(r=><div className="spread" key={r.kind}><span>{r.unit} {r.currency || labels[r.kind] || r.kind}</span>
      <strong>{r.squats>0?'+':''}{r.squats} squats</strong>
      {!!r.limit && <small>Max {r.limit} per tip</small>}{!!r.daily && <small>Max {r.daily} daily</small>}</div>)}
  </section>;
}

export function GuestPlay({data, move, select, returning}) {
  const [prompt, ask] = useState(null);
  const [catalog,set] = useState();
  const [attempt,retry] = useState(0);
  const channel = data.community.channel;
  const enabled = data.hasCatalog && !data.playCsrf;
  useEffect(()=>{
    if (!enabled) return;
    const controller = new AbortController();
    set(undefined);
    fetch('/api/community/catalog',{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(8000)])})
      .then(r=>r.ok?r.json():null).then(value=>{
        if (!controller.signal.aborted) set(value?.channel===channel?value:null);
      }).catch(()=>{if(!controller.signal.aborted)set(null);});
    return ()=>controller.abort();
  }, [channel, enabled, attempt]);
  const rewards = catalog?.rewards.map(r=>({...r, disabled:catalog.paused || (catalog.help_only && r.change>0),
    hint:r.clip?'Local animation':playSquats(r.change,true),
    icon:r.clip?'/assets/'+r.clip+'-poster.png':r.change<0?mascot.rankingFeeder:mascot.lift.ready}));
  return <div className="guest-play">
    <div className="guest-columns">
      <section className="panel guest-exercise">
        <h2>Practice mode</h2>
        <p>No camera or login required. Practice doesn’t earn Paw Coins.</p>
        <ExercisePicker options={moves} selected={move.id} onSelect={select}/>
        <button className="wide" onClick={()=>practice(move)}><Play/>Try {move.name.toLowerCase()}</button>
      </section>
      {data.guest && <section className="panel login-panel guest-wallet">
        <img src="/assets/welcome-coin.svg" alt=""/><h2>{enabled?'Your wallet':'Play with chat'}</h2>
        <p>{enabled?'Use Paw Coins to challenge or help your streamer. Sign in and complete verified '+verifiedMoves+' to earn coins.':'Sign in to contribute verified '+verifiedMoves+'.'}</p>
        <button className="wide" onClick={()=>ask({kind:'earn'})}>{enabled?'Earn Paw Coins':'Log in with Twitch'}</button>
      </section>}
      {enabled && !data.owner && catalog && <>
        <Spend coin={coin} rewards={rewards} review={id=>ask({kind:'redeem',item:rewards.find(r=>r.id===id)})}/>
        <Join art={<img src={mascot.rankingTrophy} alt=""/>} paused={!!catalog.paused}
          reason={catalog.paused?'Play paused':'Round '+catalog.round} toggle={()=>ask({kind:'join'})}/>
      </>}
    </div>
    {enabled && !data.owner && catalog && <small className="isolation">{isolation}</small>}
    {enabled && catalog===null && <p role="alert">Rewards unavailable. <button onClick={()=>retry(attempt+1)}>Retry rewards</button></p>}
    {returning && <p role="status">Your selection is ready. Only verified {verifiedMoves} count. Start the camera below when you’re ready.</p>}
    {data.owner && <p>Channel owners manage Play from Live control.</p>}
    {prompt && <LoginPrompt prompt={prompt} channel={channel} move={move} round={catalog?.round}
      enabled={enabled} close={()=>ask(null)}/>}
  </div>;
}
