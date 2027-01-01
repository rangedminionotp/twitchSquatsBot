import copy from '../../resourceProvider/overlay/OverlayView.js';
import {connecting} from '../../resourceProvider/main.js';
import {cloudOverlayData} from '../feed/data.js';
import {RotatingSupporters} from '../supporters/RotatingSupporters.jsx';
import {CloudRewardMascot} from './CloudRewardMascot.jsx';
import periodCopy from '../../resourceProvider/overlay/SupporterLeaderboard.js';
import {useOverlayRotation} from '../useOverlayRotation.js';
import {LayerRenderer} from '../layers/LayerRenderer.jsx';
import {Sunset} from './Sunset.jsx';
import {useOverlayEvents} from '../effects/useOverlayEvents.js';
import {OverlayAlert} from '../effects/OverlayAlert.jsx';
import {OverlayInteraction} from './OverlayInteraction.jsx';
import {SessionStats} from './SessionStats.jsx';

export function CloudOverlayView({state, error, embedded = false, draft, editor}) {
  const theme = draft ?? state?.theme ?? {};
  const data = cloudOverlayData(state);
  const {challenge, supporters = [], supporter_periods: supporterPeriods,
    latest_supporter: latestSupporter, interaction} = state ?? {};
  const {counter, dream, queued, finish, dreaming, event, latestIsFries, cat} =
    useOverlayEvents({state, theme, draft, editor, error});
  const alert = event && (latestIsFries ? copy.friesAlert(event.viewer, event.removed) : copy.supportAlert(event.viewer, event.added));
  const message = error || (!state ? connecting : '');
  const completedPeriods = theme.today===false ? [] : [
    [copy.todayLabel, data.completedPeriods?.today],
    [periodCopy.weeklyPeriodLabel, data.completedPeriods?.weekly],
    [periodCopy.monthlyPeriodLabel, data.completedPeriods?.monthly],
  ].filter(([, count],i) => count != null && (i===0 || theme.rotate!==false));
  const completedPeriod = completedPeriods[useOverlayRotation(completedPeriods.length)];
  const Container = embedded ? 'div' : 'main';
  const period = completedPeriod && <p className="cloud-completed-period">
    <strong>{completedPeriod[0]}</strong><span>{completedPeriod[1]}{copy.completed2}</span>
  </p>;
  const session=data.completed !== '—' && <SessionStats data={data}/>;
  const custom=theme.template && !theme.template.classic;
  const showOwed = theme.owed!==false;
  return <Container ref={counter} className="cloud-counter" data-layout={theme.layout} data-dreaming={dreaming}
    style={{'--palette':theme.numberColor,'--ef-text':theme.textColor,'--surface':theme.backgroundColor}} data-palette={theme.palette} data-font={theme.font}
    data-compact={theme.compact} data-mascot={theme.mascot}>
    {theme.palette==='sunset' && <Sunset/>}
    <OverlayAlert dream={dream} queued={queued} finish={finish} theme={theme} embedded={embedded} preview={state?.preview}/>
    {custom ? <>
      <LayerRenderer doc={theme.template} {...{data,state,editor,session}} cat={cat}/>
      {message && <p role="status">{message}</p>}
      {event && !dreaming && <p className={`cloud-event ${latestIsFries ? 'cloud-fries-alert' : 'cloud-support-alert'}`} role="status">
        {alert}
      </p>}
    </> : <>
    {theme.mascot!==false && <CloudRewardMascot cat={theme.cat}
      {...cat}/>}
    <div className="cloud-main">
      {showOwed ? <><div className="cloud-label">{copy.squatsOwed}</div>
        <strong className="cloud-debt">{data.owed}</strong></> : period}
      {!showOwed && !period && !challenge && !message && <p>No active set</p>}
      {theme.progress!==false && challenge && <div className="cloud-set"><p>{challenge.status === 'paused' ? copy.paused : copy.thisSet}{copy.symbol3}{challenge.done}{copy.symbol4}{challenge.target}</p>
        <progress value={challenge.done} max={challenge.target} aria-label={copy.currentSetProgress}/></div>}
      {message && <p role="status">{message}</p>}
      {(draft || (event && !dreaming)) && <p className={`cloud-event ${latestIsFries ? 'cloud-fries-alert' : 'cloud-support-alert'}`} role="status">
        {alert}
      </p>}
    </div>
    {theme.session!==false && session}
    {showOwed && period}
    </>}
    {interaction && <OverlayInteraction interaction={interaction}/>}
    {!custom && theme.leaders!==false && <RotatingSupporters supporters={supporters} periods={supporterPeriods} latest={latestSupporter} live={data.live}/>}
  </Container>;
}
