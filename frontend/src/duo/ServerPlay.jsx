import {Review,isolation} from '../viewer/GuestPlay.jsx';
import {playSquats,shortfall,earningBlock,matchesEarningSession} from '../viewer/entry.js';
import {request} from '../../../static/cloud/api.js';
import {useEffect, useState, useRef} from 'react';
import {Coins, Zap} from 'lucide-react';
import {mascot} from '../../../static/cloud/mascot.js';
import {Join, Spend, Wallet} from './PlayPanels.jsx';
import {usePlay} from './usePlay.js';

const coin = <Coins aria-hidden="true"/>;
const signed = n => (n>0?'+':'')+n;
const time = seconds => new Date(seconds*1000).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});

function Panel({game, children}) {
  const {data, error, retry, unavailable, refresh, retryAction} = game;
  return <div className="server-play">
    {error && <p role="alert">{error} {retry && <button onClick={retryAction}>Retry action</button>}</p>}
    {unavailable && <p role="alert">Play is offline. <button onClick={refresh}>Refresh</button></p>}
    {data ? <>
      <div className="spread summary"><b>Round {data.round} · {playSquats(data.balance)}{data.paused?' · Paused':''}{data.help_only?' · Help only':''}</b>
        <small>{data.role==='viewer'?isolation:'Play only · Your stream balance stays the same.'}</small></div>
      {children}
    </> : !error && !unavailable && <p role="status">Loading Play…</p>}
  </div>;
}

function History({game, close}) {
  const {data:{history,rewards}, page, cursor} = game;
  const labels = {earn:'Squats', revoke:'Correction', reflect:'Reflected challenge'};
  for (const reward of rewards) labels['redeem:'+reward.id]=reward.name;
  return <section className="panel">
    <div className="spread"><h2>Wallet history</h2><button onClick={close}>Close history</button></div>
    {!history.entries.length && <p>No transactions yet.</p>}
    {history.entries.map(row => <div key={row.id} className="spread record">
      <span>{labels[row.kind] || row.kind}<small>{new Date(row.created*1000).toLocaleString()} · Round {row.round}</small></span>
      <b>{signed(row.coins)} coins{row.change!==0 && ' · '+playSquats(row.change,true)}</b>
    </div>)}
    <div className="row">
      {!!cursor && <button onClick={()=>page(0)}>Latest</button>}
      {history.before && <button onClick={()=>page(history.before)}>Older</button>}
    </div>
  </section>;
}

function Challenge({game,pending}) {
  const {data, act, busy} = game;
  const i = data.invite;
  if (i?.status === 'invited') return <section className="panel">
    <h2>Challenge · {i.target} squats</h2>
    <p>Reply by {time(i.expires)}. Reflect sends the challenge back to the streamer.</p>
    <div className="row">
      <button disabled={busy || pending} onClick={()=>act('accept',i.id)}>Accept</button>
      <button disabled={busy || !!data.reflect_reason} onClick={()=>act('reflect',i.id)}>Reflect</button>
      <button disabled={busy} onClick={()=>act('skip',i.id)}>Skip</button>
      <button disabled={busy} onClick={()=>act('leave')}>Leave round</button>
    </div>
    {data.reflect_reason && <small>{data.reflect_reason}</small>}
  </section>;
  if (i?.status === 'active') return <section className="panel">
    <h2>Revenge Mode · {i.progress} / {i.target}</h2>
    <p>{data.paused?'Play paused.':'Use the camera below to complete your challenge.'}</p>
    <button disabled={busy} onClick={()=>act('leave')}>Leave round</button>
  </section>;
  return <Join art={<img alt="" src={mascot.rankingTrophy}/>} joined={data.joined}
    paused={busy || (!data.joined && !!data.paused)}
    reason={[i && 'Last challenge: '+i.status, data.reflect_reason].filter(Boolean).join(' · ')}
    toggle={()=>act(data.joined?'leave':'join')}/>;
}

export function ViewerPlay({viewer,csrf, revision, pending, invoke, reviewIntent, dismissReview}) {
  const game = usePlay(csrf,revision);
  const {data, act, busy, receipt} = game;
  const active = data?.invite?.status === 'active' && !data.paused ? data.invite.id : null;
  useEffect(() => {
    invoke('challenge',active);
    return () => invoke('challenge',null);
  },[active,invoke]);
  const [history, show] = useState(false);
  const channel = viewer.community.channel;
  const [choice, choose] = useState(reviewIntent);
  const [savingFor, remember] = useState(null);
  const [checking, check] = useState(false);
  const [message, notify] = useState('');
  const mounted = useRef(false);
  useEffect(()=>{ mounted.current=true; return ()=>{mounted.current=false;}; },[]);
  const unavailable = data && earningBlock(data,viewer,window.isSecureContext && navigator.mediaDevices?.getUserMedia);
  const rewards = data?.rewards?.map(r=>({...r, disabled:busy || checking || (!!r.reason && !shortfall(r,data)),
    icon:r.clip ? '/assets/'+r.clip+'-poster.png' : r.change<0 ? mascot.rankingFeeder : mascot.lift.ready,
    hint:r.clip?'Local animation':playSquats(r.change,true)}));
  function review(id) {
    const item = rewards.find(r=>r.id===id);
    choose({kind:'redeem',id,price:item.price,round:data.round});
    remember(null);
  }
  function close() {
    choose(null);
    dismissReview();
  }
  function earn(intent) {
    if (unavailable) return;
    if (intent) {
      remember(intent);
      notify('');
      close();
    }
    requestAnimationFrame(()=>{
      const area = document.getElementById('verified-exercise');
      area?.focus({preventScroll:true});
      (document.querySelector('.pending-reward') || area)?.scrollIntoView({block:'start'});
    });
  }
  async function resume() {
    check(true);
    notify('');
    try {
      const session = await request('/api/viewer');
      if (!mounted.current) return;
      if (!matchesEarningSession(session,csrf,channel)) {
        remember(null);
        notify('Account or channel changed. Reload to continue.');
        return;
      }
      // Re-read the current wallet. Keep the original round and price for comparison.
      const current = await game.refresh();
      if (!mounted.current) return;
      if (!current) throw Error();
      choose(savingFor);
      remember(null);
    } catch (error) {
      if (mounted.current && [401,403].includes(error.status)) {
        remember(null);
        notify('Session ended. Reload to sign in again.');
      } else if (mounted.current) notify('Could not verify your wallet. Try again.');
    } finally {
      if (mounted.current) check(false);
    }
  }
  return <Panel game={game}>
    {data?.role==='viewer' && <>
      {['redeem','join'].includes(choice?.kind) && <Review review={choice} game={game} channel={channel}
        unavailable={unavailable} start={()=>earn(choice)} close={close}/>}
      {receipt?.clip && <video key={receipt.request_id} src={'/assets/'+receipt.clip+'.webm'} autoPlay muted playsInline controls/>}
      {receipt?.change!==undefined && <p role="status">Redeemed · {receipt.change ? playSquats(receipt.change,true) : 'Local animation'}</p>}
      <div className="play-grid">
        <Wallet earn={()=>earn(null)} unavailable={unavailable} coin={coin} balance={data.coins} earned={data.earned} daily={data.daily} onHistory={()=>{show(!history);game.page(0);}}/>
        <Spend rewards={rewards} coin={coin} review={review}/>
        <Challenge game={game} pending={pending}/>
      </div>
      {history && <History game={game} close={()=>{show(false);game.page(0);}}/>}
      {savingFor && <div className="spread pending-reward">
        <span>{data.rewards.find(r=>r.id===savingFor.id)?.name || 'Reward'} · {data.coins} / {savingFor.price} Paw Coins</span>
        <button disabled={checking || busy || pending} onClick={resume}>{checking?'Checking…':'Return to reward'}</button>
        <button className="flat" disabled={checking} onClick={()=>{remember(null);notify('');}}>Cancel</button>
      </div>}
      {message && <p role="alert">{message}</p>}
      <small>Earn one Paw Coin per confirmed squat while Play is running. Corrections offset future earnings.</small>
    </>}
  </Panel>;
}

export function HostPlay({csrf}) {
  const game = usePlay(csrf);
  const {data, act, busy} = game;
  const [query, search] = useState('');
  const roster = data?.roster?.filter(m=>m.login.toLowerCase().includes(query.trim().toLowerCase()));
  return <Panel game={game}>
    {data?.role==='host' && <>
      <section className="panel">
        <div className="spread">
          <h2 className="row"><Zap/>{data.energy} available energy</h2>
          <div className="row">
            <button disabled={busy} onClick={()=>act(data.paused?'resume':'pause')}>{data.paused?'Resume Play':'Pause Play'}</button>
            <button disabled={busy} aria-pressed={!!data.help_only} onClick={()=>act(data.help_only?'both':'help')}>Help only</button>
            <button disabled={busy} onClick={()=>confirm('End all challenges and clear the roster? Wallets and Play squats carry over.') && act('round')}>New round</button>
          </div>
        </div>
        <p>Each invitation reserves {data.cost} energy for {data.target} squats. Skipped or expired invites release it. Help only blocks additions and reflections.</p>
      </section>
      <section className="panel">
        <div className="spread"><h2>Volunteers · {data.roster.length}</h2>
          <input aria-label="Find a volunteer" placeholder="Find a volunteer" value={query} onChange={e=>search(e.target.value)}/>
        </div>
        {!roster.length && <p>{query?'No matching volunteers.':'Waiting for viewers to join this round.'}</p>}
        {roster.map(m=>{
          const waiting=m.status==='invited', active=m.status==='active', cooldown=m.next_invite*1000>Date.now();
          return <div className="spread record" key={m.handle}>
            <span><b>@{m.login}</b><small>{waiting?'Reply by '+time(m.expires):active?m.progress+' / '+m.target+' squats':cooldown?'Cooling down':m.status||'Ready'}</small></span>
            {waiting?<button disabled={busy} onClick={()=>act('cancel',m.id)}>Cancel invite</button>:
              <button disabled={busy || active || cooldown || !!data.paused || data.energy<data.cost} onClick={()=>act('invite',m.handle)}>Challenge</button>}
          </div>;
        })}
      </section>
    </>}
  </Panel>;
}
