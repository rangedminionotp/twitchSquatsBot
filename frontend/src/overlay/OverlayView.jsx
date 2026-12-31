import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {drawWrappedSky} from '../../../static/cloud/wrappedSky.js';
import copy from '../resourceProvider/OverlayView.js';
import {connecting} from '../resourceProvider/main.js';
import {cloudOverlayData} from './data.js';
import {RotatingSupporters} from './RotatingSupporters.jsx';
import {CloudRewardMascot} from './CloudRewardMascot.jsx';
import {alertLayout, alertMedia, giftClips, selectedClips, previewClips} from './daydream.js';
import {SetCelebration} from './SetCelebration.jsx';
import {setClips, setGain, setPicks} from './setFX.js';
import {PeachyDaydream, SeasonalClip, useDaydream} from './PeachyDaydream.jsx';
import periodCopy from '../resourceProvider/SupporterLeaderboard.js';
import {useOverlayRotation} from './useOverlayRotation.js';
import interactionCopy from '../resourceProvider/InteractionChallenges.js';
import {ChallengeCountdown} from './ChallengeCountdown.jsx';
import {StudioEffect} from './StudioEffect.jsx';
import {LayerRenderer} from './LayerRenderer.jsx';

function Brand() {
  return <div className="brand-mark"><span className="mark"><svg className="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M3 12h4l3-8 4 16 3-8h4"/></svg></span><div><h1>{copy.squatCapture}</h1><div className="eyebrow">{copy.everyRepCounts}</div></div></div>;
}

function Progress({percent}) {
  return <div className="bar"><div className="fill" style={{width:`${percent}%`}}/></div>;
}

export function OverlayView({data}) {
  return <main className="overlay visible" data-state={data.status} aria-label={copy.squatCaptureLiveStats}>
    <div className="top-row"><Brand/><div className={`lock-pill${data.status === 'complete' ? ' complete' : ''}`}>{data.pill}</div></div>
    <div className="totals">
      <div className="total"><div className="total-label"><svg className="icon" aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>{copy.owed}</div><strong>{data.owed}</strong><small>{copy.overallRemaining}</small></div>
      <div className="total done"><div className="total-label"><svg className="icon" aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>{copy.completed}</div><strong>{data.completed}</strong><small>{data.session}</small></div>
    </div>
    <div className="challenge"><div className="count-row"><div className="count-group"><div className="count">{data.count}</div><div className="target">{copy.symbol}{data.target}{copy.reps}</div></div><div className="target">{data.percent}{copy.symbol2}</div></div><Progress percent={data.percent}/><p className="message">{data.message}</p></div>
    <div className="footer"><span>{data.viewer}</span><span>{data.footer}</span></div>
  </main>;
}

export function RefreshOverlayView({data}) {
  return <main className="overlay visible">
    <div className="top"><div><div className="eyebrow">{copy.liveRedeemChallenge}</div><h1>{copy.squatLock}</h1></div><div className={`pill${data.status === 'complete' ? ' complete' : ''}`}>{data.pill}</div></div>
    <p className="message">{data.message}</p>
    <div className="count-row"><div><div className="count">{data.count}</div><div className="target">{copy.of}{data.target}{copy.squats}</div></div><div className="target">{data.percent}{copy.symbol2}</div></div>
    <Progress percent={data.percent}/><div className="footer"><span>{data.viewer}</span><span>{data.footer}</span></div>
  </main>;
}

function Sunset() {
  const canvas = useRef(null);
  useEffect(()=>{drawWrappedSky(canvas.current.getContext('2d'));},[]);
  return <canvas ref={canvas} width="1200" height="555" className="cloud-sunset" aria-hidden="true"/>;
}

// React to new reps only, never to the first snapshot or a theme change.
function useLiftEvent(state,enabled,customSets) {
  const previous = useRef(null);
  const [lift,setLift] = useState(null);
  const lifetime = state?.lifetime;
  const set = state?.challenge;
  useEffect(()=>{
    const last = previous.current;
    previous.current = {lifetime,set};
    if (!enabled) { setLift(null); return; }
    if (last?.lifetime==null || !(lifetime>last.lifetime)) return;
    const completed = last.set && last.set.done + lifetime - last.lifetime >= last.set.target;
    if (completed && customSets) { setLift(null); return; }
    setLift({id:'lift-'+lifetime,animation:completed?'complete':'rep'});
  },[lifetime,enabled,customSets,set?.done,set?.target]);
  useEffect(()=>{
    if (!lift) return;
    const timer = setTimeout(()=>setLift(null),1000);
    return ()=>clearTimeout(timer);
  },[lift]);
  return enabled ? lift : null;
}

export function CloudOverlayView({state, error, embedded = false, draft, editor}) {
  const theme = draft ?? state?.theme ?? {};
  const data = cloudOverlayData(state);
  const {challenge, animation = 'both', supporters = [], supporter_periods: supporterPeriods,
    latest_supporter: latestSupporter, interaction} = state ?? {};
  const reactions = theme.animation ?? animation;
  const {fries, support, preview:signal} = error ? {} : state ?? {};
  const preview = signal && (signal.rule || Object.hasOwn(previewClips,signal.animation) || Object.hasOwn(setClips,signal.animation)) ? null : signal;
  const enabled = state && theme.mascot!==false;
  const subs = enabled ? selectedClips(theme,reactions) : [];
  const sets = enabled ? setPicks(theme) : [];
  const [queued,finish] = useDaydream(editor?.liveState ?? state,subs,signal,enabled ? giftClips(theme,subs) : [],sets,theme);
  const dream = state?.preview?.daydream ?? (draft && preview ? null : queued);
  // Keep the card stable through a queue, including when the next set starts.
  const counter = useRef(null);
  const dreaming = !!dream && dream.effect?.type!=='pulse';
  useLayoutEffect(()=>{
    if (!dreaming) return;
    const node = counter.current;
    node.style.height = getComputedStyle(node).height;
    node.dataset.alertLayout = alertLayout(node.clientHeight);
    return ()=>{
      node.style.height = '';
      delete node.dataset.alertLayout;
    };
  },[dreaming]);
  const message = error || (!state ? connecting : '');
  const completedPeriods = theme.today===false ? [] : [
    [copy.todayLabel, data.completedPeriods?.today],
    [periodCopy.weeklyPeriodLabel, data.completedPeriods?.weekly],
    [periodCopy.monthlyPeriodLabel, data.completedPeriods?.monthly],
  ].filter(([, count],i) => count != null && (i===0 || theme.rotate!==false));
  const completedPeriod = completedPeriods[useOverlayRotation(completedPeriods.length)];
  const latestIsFries = fries && (!support || fries.created >= support.created);
  const lifting=theme.template && !theme.template.classic
    ? theme.template.layers.some(l=>l.visible && l.type==='cat' && l.props.cat==='lift')
    : theme.mascot!==false && theme.cat==='lift';
  const lift = useLiftEvent(state,lifting && !error,Array.isArray(theme.setAnimations));
  const latestKind = latestIsFries ? 'fries' : 'surprise';
  const event = latestIsFries ? fries : support;
  const active = preview ?? lift;
  const kind = active?.animation ?? latestKind;
  const allow = (active && !active.viewerEvent) || reactions==='both' || reactions===kind;
  const Container = embedded ? 'div' : 'main';
  const period = completedPeriod && <p className="cloud-completed-period">
    <strong>{completedPeriod[0]}</strong><span>{completedPeriod[1]}{copy.completed2}</span>
  </p>;
  const session=data.completed !== '—' && <div className="cloud-session-stats">
      <h2>{data.live ? periodCopy.livePeriodLabel : periodCopy.previousPeriodLabel}</h2>
      <p className="cloud-session-debt">
        <span>{data.completed}{copy.completed2}</span>
        {data.added != null && <span className="cloud-session-added">{copy.sessionAdded(data.added)}</span>}
        {data.removed != null && <span className="cloud-session-forgiven">{copy.sessionRemoved(data.removed)}</span>}
      </p>
    </div>;
  const custom=theme.template && !theme.template.classic;
  const showOwed = theme.owed!==false;
  return <Container ref={counter} className="cloud-counter" data-layout={theme.layout} data-dreaming={dreaming}
    style={{'--palette':theme.numberColor,'--ef-text':theme.textColor,'--surface':theme.backgroundColor}} data-palette={theme.palette} data-font={theme.font}
    data-compact={theme.compact} data-mascot={theme.mascot}>
    {theme.palette==='sunset' && <Sunset/>}
    {dream?.kind==='seasonal' ? <SeasonalClip key={dream.id} event={dream} theme={theme}
      silent={embedded} onFinish={finish}/> : dream?.effect ? <StudioEffect key={dream.id} event={dream} theme={theme}
      silent={embedded && dream===queued} onFinish={dream===queued?finish:state.preview.onFinish}/> : dream?.kind==='set' ? <div className="cloud-daydream" role="status">
      <SetCelebration key={dream.id} clip={dream.clip} gain={setGain(theme,embedded)} onFinish={finish}/>
      <div className="dream-caption"><strong>{copy.setCelebration}</strong>
        <span>{dream.preview ? copy.setPreview : copy.setReps(dream.reps)}</span>
      </div>
    </div> : dream && <PeachyDaydream key={dream.id} event={dream}
      media={alertMedia(dream.clip,theme,embedded,dream!==queued,dream.kind)}
      onFinish={dream===queued ? finish : state.preview.onFinish}/>}
    {custom ? <>
      <LayerRenderer doc={theme.template} {...{data,state,editor,session}} cat={{
        animation:allow?kind:null,eventId:active?'preview-'+active.id:event?.id,paused:challenge?.status==='paused'}}/>
      {message && <p role="status">{message}</p>}
      {event && !dreaming && <p className={`cloud-event ${latestIsFries ? 'cloud-fries-alert' : 'cloud-support-alert'}`} role="status">
        {latestIsFries ? copy.friesAlert(fries.viewer,fries.removed):copy.supportAlert(support.viewer,support.added)}
      </p>}
    </> : <>
    {theme.mascot!==false && <CloudRewardMascot cat={theme.cat}
      animation={allow ? kind : null}
      eventId={active ? `preview-${active.id}` : event?.id} paused={challenge?.status === 'paused'}/>}
    <div className="cloud-main">
      {showOwed ? <><div className="cloud-label">{copy.squatsOwed}</div>
        <strong className="cloud-debt">{data.owed}</strong></> : period}
      {!showOwed && !period && !challenge && !message && <p>No active set</p>}
      {theme.progress!==false && challenge && <div className="cloud-set"><p>{challenge.status === 'paused' ? copy.paused : copy.thisSet}{copy.symbol3}{challenge.done}{copy.symbol4}{challenge.target}</p>
        <progress value={challenge.done} max={challenge.target} aria-label={copy.currentSetProgress}/></div>}
      {message && <p role="status">{message}</p>}
      {(draft || (event && !dreaming)) && <p className={`cloud-event ${latestIsFries ? 'cloud-fries-alert' : 'cloud-support-alert'}`} role="status">
        {event && (latestIsFries ? copy.friesAlert(fries.viewer, fries.removed) : copy.supportAlert(support.viewer, support.added))}
      </p>}
    </div>
    {theme.session!==false && session}
    {showOwed && period}
    </>}
    {interaction && <p className="cloud-interaction" role="status">
      {interaction.completed ? interactionCopy.overlayCompleted(interaction.title)
        : <>{interactionCopy.overlayPending(interaction.title, interaction.viewer)}
          {interaction.ends_at != null && <><span>{copy.symbol3}</span>
            <ChallengeCountdown endsAt={interaction.ends_at} title={interaction.title}/></>}
          {(interaction.completion === 'counted' || interaction.completion === 'manual' && interaction.goal?.default > 1) &&
            <span>{copy.symbol3}{interactionCopy.progress(interaction.progress, interaction.goal.default)}</span>}</>}
    </p>}
    {!custom && theme.leaders!==false && <RotatingSupporters supporters={supporters} periods={supporterPeriods} latest={latestSupporter} live={data.live}/>}
  </Container>;
}
