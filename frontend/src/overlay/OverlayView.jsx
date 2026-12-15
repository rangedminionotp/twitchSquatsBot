import copy from '../resourceProvider/OverlayView.js';
import {connecting} from '../resourceProvider/main.js';
import {cloudOverlayData} from './data.js';
import {RotatingSupporters} from './RotatingSupporters.jsx';
import {CloudRewardMascot} from './CloudRewardMascot.jsx';
import periodCopy from '../resourceProvider/SupporterLeaderboard.js';
import {useOverlayRotation} from './useOverlayRotation.js';
import interactionCopy from '../resourceProvider/InteractionChallenges.js';
import {ChallengeCountdown} from './ChallengeCountdown.jsx';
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

export function CloudOverlayView({state, error, embedded = false, localPreview, draft}) {
  const theme = draft ?? state?.theme ?? {};
  const data = cloudOverlayData(state);
  const {challenge, animation = 'both', supporters = [], supporter_periods: supporterPeriods,
    latest_supporter: latestSupporter, interaction} = state ?? {};
  const {fries, support, preview = localPreview} = error ? {} : state ?? {};
  const message = error || (!state ? connecting : '');
  const completedPeriods = [
    [copy.todayLabel, data.completedPeriods?.today],
    [periodCopy.weeklyPeriodLabel, data.completedPeriods?.weekly],
    [periodCopy.monthlyPeriodLabel, data.completedPeriods?.monthly],
  ].filter(([, count]) => count != null);
  const completedPeriod = completedPeriods[useOverlayRotation(completedPeriods.length)];
  const latestIsFries = fries && (!support || fries.created >= support.created);
  const latestKind = latestIsFries ? 'fries' : 'surprise';
  const event = latestIsFries ? fries : support;
  const Container = embedded ? 'div' : 'main';
  return <Container className="cloud-counter" data-palette={theme.palette} data-font={theme.font}
    data-compact={theme.compact} data-mascot={theme.mascot}>
    {theme.mascot!==false && <CloudRewardMascot animation={preview?.animation ?? (animation === 'both' || animation === latestKind ? latestKind : null)}
      eventId={preview ? `preview-${preview.id}` : event?.id} paused={challenge?.status === 'paused'}/>}
    <div><h1>{copy.squatsOwed}</h1><strong className="cloud-debt">{data.owed}</strong>
      {challenge && <div className="cloud-set"><p>{challenge.status === 'paused' ? copy.paused : copy.thisSet}{copy.symbol3}{challenge.done}{copy.symbol4}{challenge.target}</p>
        <progress value={challenge.done} max={challenge.target} aria-label={copy.currentSetProgress}/></div>}
      {message && <p role="status">{message}</p>}
      {event && <p className={latestIsFries ? 'cloud-fries-alert' : 'cloud-support-alert'} role="status">
        {latestIsFries ? copy.friesAlert(fries.viewer, fries.removed) : copy.supportAlert(support.viewer, support.added)}
      </p>}
    </div>
    {data.completed !== '—' && <div className="cloud-session-stats">
      <h2>{data.live ? periodCopy.livePeriodLabel : periodCopy.previousPeriodLabel}</h2>
      <p className="cloud-session-debt">
        <span>{data.completed}{copy.completed2}</span>
        {data.added != null && <span className="cloud-session-added">{copy.sessionAdded(data.added)}</span>}
        {data.removed != null && <span className="cloud-session-forgiven">{copy.sessionRemoved(data.removed)}</span>}
      </p>
    </div>}
    {completedPeriod && <p className="cloud-completed-period">
      <strong>{completedPeriod[0]}</strong><span>{completedPeriod[1]}{copy.completed2}</span>
    </p>}
    {interaction && <p className="cloud-interaction" role="status">
      {interaction.completed ? interactionCopy.overlayCompleted(interaction.title)
        : <>{interactionCopy.overlayPending(interaction.title, interaction.viewer)}
          {interaction.ends_at != null && <><span>{copy.symbol3}</span>
            <ChallengeCountdown endsAt={interaction.ends_at} title={interaction.title}/></>}
          {(interaction.completion === 'counted' || interaction.completion === 'manual' && interaction.goal?.default > 1) &&
            <span>{copy.symbol3}{interactionCopy.progress(interaction.progress, interaction.goal.default)}</span>}</>}
    </p>}
    {theme.leaders!==false && <RotatingSupporters supporters={supporters} periods={supporterPeriods} latest={latestSupporter} live={data.live}/>}
  </Container>;
}
