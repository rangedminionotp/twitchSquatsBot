import {viewerLinks} from '../navigation.js';

const degrees = value => value == null ? '—°' : `${Math.round(value)}°`;

export function ViewerView({data, video, canvas, device, setDevice, invoke}) {
  const {user, guest, community, cameraOn, busy, signedIn, count, target, result, angle, mode} = data;
  const [step, label, help] = data.coaching;
  const tracking = mode === 'tracking' ? 'Active' : mode === 'paused' ? 'Paused' : mode.startsWith('calibrat') ? 'Learning' : 'Idle';
  return <>
    <div className="ambient ambient-one"/><div className="ambient ambient-two"/>
    <header className="topbar">
      <a className="brand" href={viewerLinks.viewer} aria-label="Community Squats home"><span className="brand-mark">S</span><span>Community Squats</span></a>
      <div className="account"><span className="live-dot"/><span>{user ? `${user.login} · signed in` : guest ? 'Guest' : 'Checking session…'}</span>{signedIn && <button className="quiet" disabled={busy} onClick={() => invoke('logout')}>Log out</button>}</div>
    </header>
    <main>
      <section className="hero"><div><p className="eyebrow">LIVE COMMUNITY CHALLENGE</p><h1>Move together.<br/><span>Make it count.</span></h1><p className="intro">Complete locally verified squats and add them to <strong>{community?.channel || 'the stream'}</strong>. Your camera never leaves this device.</p></div><div className="total-card"><span>COMMUNITY COUNT</span><strong>{data.total}</strong><small>all-time verified squats</small></div></section>
      {guest && <section className="login-panel"><div><p className="eyebrow">TWITCH IDENTITY</p><h2>Join the experiment</h2><p>Sign in so your daily allowance and contributions stay attached to you.</p></div><a className="button primary twitch" href={viewerLinks.login}><span>◆</span> Continue with Twitch</a></section>}
      <section className="workspace" aria-label="Viewer capture">
        <article className="camera-card">
          <div className="card-head"><div><p className="eyebrow">LOCAL POSE CHECK</p><h2>Your movement</h2></div><span className={`badge${cameraOn ? ' active' : ''}`}>{cameraOn ? mode === 'tracking' ? 'Counting' : mode.startsWith('calibrat') ? 'Calibrating' : 'Camera on' : 'Camera off'}</span></div>
          <div className="camera-stage"><video ref={video} autoPlay playsInline muted/><canvas ref={canvas}/>
            {!cameraOn && <div className="camera-placeholder"><span className="camera-icon">◉</span><strong>Camera stays private</strong><small>Start it when you are ready</small></div>}
            <div className="angle-pill"><span>LIVE KNEE ANGLE</span><strong>{degrees(angle)}</strong></div>
            <div className="rep-orb"><small>THIS RUN</small><strong>{count}</strong><span>/ {target}</span></div>
          </div>
          <div className="camera-actions">
            <select aria-label="Camera device" disabled={busy || cameraOn} value={device} onChange={event => setDevice(event.target.value)}><option value="">Default camera</option>{data.devices.map((item,i) => <option key={item.deviceId} value={item.deviceId}>{item.label || `Camera ${i + 1}`}</option>)}</select>
            <button className="button secondary" disabled={busy || !signedIn || cameraOn} onClick={() => invoke('open', device)}>Start camera</button>
            <button className="button quiet" disabled={!cameraOn} onClick={() => invoke('stop')}>Stop</button>
            <button className="button primary" disabled={busy || !signedIn || !cameraOn || data.cap || data.pending || data.sending || mode === 'calibration-submit'} onClick={() => invoke('calibrate')}>Calibrate &amp; play</button>
            {data.pending && <button className="button warning" disabled={busy || data.sending} onClick={() => invoke('retry')}>Retry saved rep</button>}
          </div>
        </article>
        <aside className="side-stack">
          <article className="status-card"><div className="card-head"><div><p className="eyebrow">TODAY</p><h2>Your contribution</h2></div><strong>{data.allowance}</strong></div><div className="meter"><span style={{width:`${data.dailyPercent}%`}}/></div><p>{data.cap ? 'Daily limit reached. Come back tomorrow.' : signedIn && community ? `${community.remaining_today} contributions remaining today.` : 'Sign in to see your allowance.'}</p></article>
          <article className="coach-card"><p className="eyebrow">FORM COACH</p><div className="coach-line"><span>{step}</span><div><strong>{label}</strong><small>{help}</small></div></div><div className="calibration-meter"><span style={{width:`${100 * (result?.calibration_progress ?? 0)}%`}}/></div><dl className="metrics">{[['Current',degrees(angle)],['Standing',degrees(result?.standing_angle)],['Squat depth',degrees(result?.squat_angle)],['Tracking',tracking]].map(([name,value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl></article>
          <article className="privacy-card"><span className="shield">✓</span><div><strong>Private by design</strong><p>Video and pose landmarks stay in your browser. Only calibrated cumulative totals are sent.</p>{signedIn && <button className="quiet" disabled={busy} onClick={() => { if (window.confirm('Delete your Viewer data and remove your contributions from the community total? This cannot be undone.')) invoke('delete'); }}>Delete my viewer data</button>}</div></article>
        </aside>
      </section>
      <section className="flow"><div><span>01</span><strong>Sign in</strong><small>Twitch identifies your daily allowance.</small></div><i/><div><span>02</span><strong>Calibrate</strong><small>Show one comfortable full squat.</small></div><i/><div><span>03</span><strong>Contribute</strong><small>Every accepted rep joins the community.</small></div></section>
      <p className={`status${data.error ? ' error' : ''}`} role="status">{data.status}</p>
      <footer className="legal-links"><a href={viewerLinks.privacy}>Privacy</a><a href={viewerLinks.rules}>Game rules</a></footer>
    </main>
  </>;
}
