import copy from '../resourceProvider/pages/ViewerView.js';
import {viewerLinks} from '../shared/navigation/navigation.js';

const degrees = value => value == null ? '—°' : `${Math.round(value)}°`;

export function ViewerView({data, video, canvas, device, setDevice, invoke}) {
  const {user, guest, community, cameraOn, busy, signedIn, count, target, result, angle, mode} = data;
  const [step, label, help] = data.coaching;
  const tracking = mode === 'tracking' ? copy.trackingActive : mode === 'paused' ? copy.trackingPaused : mode.startsWith('calibrat') ? copy.trackingLearning : copy.trackingIdle;
  return <>
    <div className="ambient ambient-one"/><div className="ambient ambient-two"/>
    <header className="topbar">
      <a className="brand" href={viewerLinks.viewer} aria-label={copy.brandLinkLabel}><span className="brand-mark">{copy.brandIcon}</span><span>{copy.header}</span></a>
      <div className="account"><span className="live-dot"/><span>{user ? copy.signedIn(user.login) : guest ? copy.guest : copy.checkingSession}</span>{signedIn && <button className="quiet" disabled={busy} onClick={() => invoke('logout')}>{copy.logOut}</button>}</div>
    </header>
    <main>
      <section className="hero"><div><p className="eyebrow">{copy.eyebrow}</p><h1>{copy.title1}<br/><span>{copy.title2}</span></h1><p className="intro">{copy.descriptionStart}<strong>{community?.channel || copy.theStream}</strong>{copy.descriptionEnd}</p></div><div className="total-card"><span>{copy.communityCount}</span><strong>{data.total}</strong><small>{copy.totalDescription}</small></div></section>
      {guest && <section className="login-panel"><div><p className="eyebrow">{copy.twitchIdentity}</p><h2>{copy.joinTheExperiment}</h2><p>{copy.loginDescription}</p></div><a className="button primary twitch" href={viewerLinks.login}><span>{copy.symbol}</span>{copy.loginButton}</a></section>}
      <section className="workspace" aria-label={copy.viewerCapture}>
        <article className="camera-card">
          <div className="card-head"><div><p className="eyebrow">{copy.localPoseCheck}</p><h2>{copy.yourMovement}</h2></div><span className={`badge${cameraOn ? ' active' : ''}`}>{cameraOn ? mode === 'tracking' ? copy.counting : mode.startsWith('calibrat') ? copy.calibrating : copy.cameraOn : copy.cameraOff}</span></div>
          <div className="camera-stage"><video ref={video} autoPlay playsInline muted/><canvas ref={canvas}/>
            {!cameraOn && <div className="camera-placeholder"><span className="camera-icon">{copy.symbol2}</span><strong>{copy.cameraStaysPrivate}</strong><small>{copy.startItWhenYouAreReady}</small></div>}
            <div className="angle-pill"><span>{copy.liveKneeAngle}</span><strong>{degrees(angle)}</strong></div>
            <div className="rep-orb"><small>{copy.thisRun}</small><strong>{count}</strong><span>{copy.symbol3}{target}</span></div>
          </div>
          <div className="camera-actions">
            <select aria-label={copy.cameraDevice} disabled={busy || cameraOn} value={device} onChange={event => setDevice(event.target.value)}><option value="">{copy.defaultCamera}</option>{data.devices.map((item,i) => <option key={item.deviceId} value={item.deviceId}>{item.label || copy.camera(i + 1)}</option>)}</select>
            <button className="button secondary" disabled={busy || !signedIn || cameraOn} onClick={() => invoke('open', device)}>{copy.startCamera}</button>
            <button className="button quiet" disabled={!cameraOn} onClick={() => invoke('stop')}>{copy.stop}</button>
            <button className="button primary" disabled={busy || !signedIn || !cameraOn || data.cap || data.pending || data.sending || mode === 'calibration-submit'} onClick={() => invoke('calibrate')}>{copy.calibratePlay}</button>
            {data.pending && <button className="button warning" disabled={busy || data.sending} onClick={() => invoke('retry')}>{copy.retrySavedRep}</button>}
          </div>
        </article>
        <aside className="side-stack">
          <article className="status-card"><div className="card-head"><div><p className="eyebrow">{copy.today}</p><h2>{copy.yourContribution}</h2></div><strong>{data.allowance}</strong></div><div className="meter"><span style={{width:`${data.dailyPercent}%`}}/></div><p>{data.cap ? copy.limitNotice : signedIn && community ? copy.contributionsRemainingToday(community.remaining_today) : copy.allowancePlaceholder}</p></article>
          <article className="coach-card"><p className="eyebrow">{copy.formCoach}</p><div className="coach-line"><span>{step}</span><div><strong>{label}</strong><small>{help}</small></div></div><div className="calibration-meter"><span style={{width:`${100 * (result?.calibration_progress ?? 0)}%`}}/></div><dl className="metrics">{[[copy.currentMetric,degrees(angle)],[copy.standingMetric,degrees(result?.standing_angle)],[copy.depthMetric,degrees(result?.squat_angle)],[copy.trackingMetric,tracking]].map(([name,value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl></article>
          <article className="privacy-card"><span className="shield">{copy.symbol4}</span><div><strong>{copy.privateByDesign}</strong><p>{copy.privacyDescription}</p>{signedIn && <button className="quiet" disabled={busy} onClick={() => { if (window.confirm(copy.deleteConfirmation)) invoke('delete'); }}>{copy.deleteMyViewerData}</button>}</div></article>
        </aside>
      </section>
      <section className="flow"><div><span>{copy.symbol01}</span><strong>{copy.signIn}</strong><small>{copy.step1Description}</small></div><i/><div><span>{copy.symbol02}</span><strong>{copy.calibrate}</strong><small>{copy.step2Description}</small></div><i/><div><span>{copy.symbol03}</span><strong>{copy.contribute}</strong><small>{copy.step3Description}</small></div></section>
      <p className={`status${data.error ? ' error' : ''}`} role="status">{data.status}</p>
      <footer className="legal-links"><a href={viewerLinks.privacy}>{copy.privacy}</a><a href={viewerLinks.rules}>{copy.gameRules}</a></footer>
    </main>
  </>;
}
