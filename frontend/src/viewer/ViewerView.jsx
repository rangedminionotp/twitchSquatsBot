import {ViewerAccount, Discovery, GuestPlay, PlayGuide, PublicRules, Kittens} from './GuestPlay.jsx';
import {viewerEntry} from './entry.js';
import {practiceMoves} from '../../../static/cloud/welcome.js';
import {ViewerPlay} from '../duo/ServerPlay.jsx';
import {useEffect, useState} from 'react';
import {Dumbbell, ExternalLink} from 'lucide-react';
import {ChannelBanner, ChannelNav, viewerPages} from '../duo/Channel.jsx';
import {mascot} from '../../../static/cloud/mascot.js';
import copy from '../resourceProvider/ViewerView.js';
import {viewerLinks} from '../navigation.js';

const degrees = value => value == null ? '—°' : `${Math.round(value)}°`;

export function ViewerView({data, video, canvas, device, setDevice, invoke}) {
  const {guest, community, cameraOn, busy, signedIn, count, target, result, angle, mode} = data;
  const [step, label, help] = data.coaching;
  const tracking = mode === 'tracking' ? copy.trackingActive : mode === 'paused' ? copy.trackingPaused : mode.startsWith('calibrat') ? copy.trackingLearning : copy.trackingIdle;
  const [entry] = useState(()=>viewerEntry(location.search));
  const [term,setTerm] = useState(()=>new URLSearchParams(location.search).get('find') || '');
  const [review, setReview] = useState(entry.review);
  const [move, pick] = useState(()=>practiceMoves.find(m=>m.id===entry.move) || practiceMoves[0]);
  const [hash, setHash] = useState(location.hash);
  const {board, activity, support, owed} = data.navigation || {};
  const discover = hash==='#discover';
  const showSupport = !!support && hash === '#support';
  useEffect(() => {
    if (entry.login) {
      const url = new URL(location.href);
      for (const key of ['login','review','reward','price','round']) url.searchParams.delete(key);
      history.replaceState({...history.state, loginReturn:true},'',url);
    }
    const restore = e=>{if(e.persisted) location.reload();};
    window.addEventListener('pageshow',restore);
    const change = () => setHash(location.hash);
    window.addEventListener('hashchange', change);
    return () => {window.removeEventListener('hashchange', change);window.removeEventListener('pageshow',restore);};
  }, []);
  useEffect(() => {
    if ((showSupport || discover) && (cameraOn || mode === 'opening')) invoke('stop');
  }, [showSupport, discover, cameraOn, mode, invoke]);
  const pages = viewerPages({play:'#play', board, activity:board && activity && board+'?type=activity', support:support && '#support'});
  return <div className="react-console duo-viewer">
    <ChannelNav current={discover?'discover':showSupport?'support':'play'} pages={pages}>
      <ViewerAccount term={discover?term:null} data={data} invoke={invoke} tab={discover?'discover':showSupport?'support':'play'} move={move.id}/>
    </ChannelNav>
    <main>
      {entry.login && entry.login!=='ok' && <p role="status">{entry.login==='cancelled'?'Login cancelled. You can keep browsing.':'Login failed. Please try again.'}</p>}
      {data.mismatch && <p role="alert">Channel unavailable. <a href="/viewer#discover">Find a streamer</a></p>}
      {discover && !data.mismatch && <Discovery term={term} set={setTerm} channel={community?.channel} error={data.error} retry={()=>invoke('reload')}/>}
      <div hidden={discover || data.mismatch}>
      <ChannelBanner channel={community?.channel} title={showSupport?'Support':'Play with chat'}
        description={showSupport?'Tips are handled by Streamlabs.':'Move with chat. Every verified squat counts toward the community total.'}
        artwork={<img src={showSupport?mascot.rankingTrophy:guest?'/assets/welcome-coin.svg':mascot.lift.ready} alt=""/>}>
        <div className="duo-total"><Dumbbell size={18}/>
          {owed!=null ? <><strong>{owed.toLocaleString()}</strong> owed by @{community.channel}</> : null}
          <span><strong>{data.total}</strong> {copy.totalDescription}</span>
        </div>
      </ChannelBanner>
      {showSupport && <section className="login-panel">
        <div><h2>Support @{community.channel}</h2><p>Choose your amount and confirm on Streamlabs. Opening the page won’t charge you.</p></div>
        <a href={support} className="button primary" target="_blank" rel="noopener noreferrer">Open Streamlabs <ExternalLink size={16}/></a>
      </section>}
      <div hidden={showSupport}>
      {!discover && !showSupport && (data.playCsrf || (guest && data.hasCatalog)) && <PlayGuide/>}
      {!discover && !showSupport && community && <GuestPlay data={data} move={move} select={id=>pick(practiceMoves.find(m=>m.id===id))}
        returning={entry.review?.kind==='earn' && signedIn}/>}
      {data.playCsrf && !discover && !showSupport && <ViewerPlay viewer={data} reviewIntent={review} dismissReview={()=>setReview(null)} key={data.playCsrf+':'+community.channel} csrf={data.playCsrf} invoke={invoke}
        revision={community?.today} pending={data.pending || data.sending}/>}
      {data.storageWarning && <p role="alert">{data.storageWarning}</p>}
      <section id="verified-exercise" tabIndex={-1} className="workspace" aria-label={copy.viewerCapture}>
        <article className="camera-card">
          <div className="card-head"><div><p className="eyebrow">{copy.localPoseCheck}</p><h2>{copy.yourMovement}</h2></div><span className={`badge${cameraOn ? ' active' : ''}`}>{cameraOn ? mode === 'tracking' ? copy.counting : mode.startsWith('calibrat') ? copy.calibrating : copy.cameraOn : copy.cameraOff}</span></div>
          <div className="camera-stage"><video ref={video} autoPlay playsInline muted/><canvas ref={canvas}/>
            {!cameraOn && <div className="camera-placeholder"><span className="camera-icon">{copy.symbol2}</span><strong>{copy.cameraStaysPrivate}</strong><small>{copy.startItWhenYouAreReady}</small></div>}
            <div className="angle-pill"><span>{copy.liveKneeAngle}</span><strong>{degrees(angle)}</strong></div>
            <div className="rep-orb"><small>{copy.thisRun}</small><strong>{count}</strong><span>{copy.symbol3}{target}</span></div>
          </div>
          <div className="camera-actions">
            <select aria-label={copy.cameraDevice} disabled={busy || cameraOn} value={device} onChange={event => setDevice(event.target.value)}><option value="">{copy.defaultCamera}</option>{data.devices.map((item,i) => <option key={item.deviceId} value={item.deviceId}>{item.label || copy.camera(i + 1)}</option>)}</select>
            <button className="button secondary" disabled={busy || !signedIn || cameraOn || data.pending || data.sending} onClick={() => invoke('open', device)}>{copy.startCamera}</button>
            <button className="button quiet" disabled={!cameraOn} onClick={() => invoke('stop')}>{copy.stop}</button>
            <button className="button primary" disabled={busy || !signedIn || !cameraOn || data.cap || data.pending || data.sending || mode === 'calibration-submit'} onClick={() => invoke('calibrate')}>{copy.calibratePlay}</button>
            {data.pending && <button className="button warning" disabled={busy || data.sending} onClick={() => invoke('retry')}>{copy.retrySavedRep}</button>}
          </div>
        </article>
        <aside className="side-stack">
          <article className="status-card"><div className="card-head"><div><p className="eyebrow">{copy.today}</p><h2>{copy.yourContribution}</h2></div><strong>{data.allowance}</strong></div><div className="meter"><span style={{width:`${data.dailyPercent}%`}}/></div><p>{data.cap ? copy.limitNotice : signedIn && community ? copy.contributionsRemainingToday(community.remaining_today) : copy.allowancePlaceholder}</p></article>
          <article className="coach-card"><p className="eyebrow">{copy.formCoach}</p><div className="coach-line"><span>{step}</span><div><strong>{label}</strong><small>{help}</small></div></div><div className="calibration-meter"><span style={{width:`${100 * (result?.calibration_progress ?? 0)}%`}}/></div><dl className="metrics">{[[copy.currentMetric,degrees(angle)],[copy.standingMetric,degrees(result?.standing_angle)],[copy.depthMetric,degrees(result?.squat_angle)],[copy.trackingMetric,tracking]].map(([name,value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl></article>
          <article className="privacy-card"><span className="shield">{copy.symbol4}</span><div><strong>{copy.privateByDesign}</strong><p>{copy.privacyDescription}</p>{signedIn && data.canDelete && <button className="quiet" disabled={busy || data.sending} onClick={() => { if (window.confirm(copy.deleteConfirmation)) invoke('delete'); }}>{copy.deleteMyViewerData}</button>}</div></article>
        </aside>
      </section>
      <section className="flow"><div><span>{copy.symbol01}</span><strong>{copy.signIn}</strong><small>{copy.step1Description}</small></div><i/><div><span>{copy.symbol02}</span><strong>{copy.calibrate}</strong><small>{copy.step2Description}</small></div><i/><div><span>{copy.symbol03}</span><strong>{copy.contribute}</strong><small>{copy.step3Description}</small></div></section>
      <p className={`status${data.error ? ' error' : ''}`} role="status">{data.status}</p>
      {data.error && !signedIn && <button className="button secondary" disabled={busy} onClick={()=>invoke('reload')}>Retry</button>}
      </div>
      {!discover && community && <div className="guest-play">
        <PublicRules rates={data.navigation?.rates}/><Kittens/>
      </div>}
      </div>
      <footer className="legal-links"><a href={viewerLinks.privacy}>{copy.privacy}</a><a href={viewerLinks.rules}>{copy.gameRules}</a></footer>
    </main>
  </div>;
}
