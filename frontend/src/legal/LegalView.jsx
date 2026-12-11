import {viewerLinks} from '../navigation.js';

function Privacy() {
  return (
      <main className="legal-main">
    <p className="eyebrow">PLAIN-LANGUAGE PRIVACY NOTICE</p><h1>Your camera stays with you.</h1>
    <p className="legal-lead">Community Squats uses your browser to check movement. The service receives small counting records, not a video feed.</p>
    <section className="legal-card legal-note"><h2>What never leaves your device</h2><p><strong>Camera video and MediaPipe pose landmarks are processed in browser memory and are not uploaded to or stored by Community Squats.</strong> Closing the page or camera ends that local processing.</p></section>
    <section className="legal-card"><h2>What the service stores</h2><ul><li>Your Twitch numeric user ID and current login name after Twitch sign-in.</li><li>A short-lived signed-in session and anti-forgery value. Viewer OAuth access and refresh tokens are not retained after identity verification.</li><li>Server-issued run IDs, calibration standing/squat angles and duration, cumulative rep counts, sequence numbers, elapsed timing, daily totals and automated abuse flags.</li></ul></section>
    <section className="legal-card"><h2>Why it is used</h2><p>The data attaches your daily 100-rep allowance to one Twitch identity, adds accepted reps to the stream's Community Count, prevents accidental duplicates, and helps the broadcaster review obviously impossible submissions.</p></section>
    <section className="legal-card"><h2>Services involved</h2><p>Twitch handles sign-in under its own privacy terms. Your browser downloads the pose library/model from jsDelivr and Google-hosted MediaPipe model storage. The hosting and reverse-proxy provider may process normal connection metadata such as IP address for delivery and security; the Community Squats application database does not intentionally store your IP address.</p></section>
    <section className="legal-card"><h2>Retention and deletion</h2><p>Live participation data remains until you delete it or the operator removes it. While signed in, select <strong>Delete my viewer data</strong> on the Viewer page to erase your Viewer identity, calibration/runs, flags and contributions; accepted reps are removed from the Community Count. Operational backups may retain deleted records until the operator's backup retention period expires.</p></section>
    <section className="legal-card"><h2>Important limitation</h2><p>Browser-local checks discourage casual cheating but cannot cryptographically prove exercise. This is an entertainment feature with no cash value, prizes, withdrawals or financial rights.</p></section>
    <div className="legal-actions"><a className="button primary" href={viewerLinks.viewer}>Back to Community Squats</a><a className="button secondary" href={viewerLinks.rules}>Read the game rules</a></div>
    <p className="legal-updated">Last updated: October 29, 2026. Questions or deletion help: contact the stream operator.</p>
  </main>
  );
}

function Rules() {
  return (
      <main className="legal-main">
    <p className="eyebrow">COMMUNITY GAME RULES</p><h1>Move honestly. Cause chaos responsibly.</h1>
    <p className="legal-lead">This is a stream interaction experiment: complete locally checked squats, grow the Community Count, and use the result only for entertainment.</p>
    <section className="legal-card"><h2>How a rep counts</h2><ul><li>Sign in with your own Twitch account and allow camera access on your device.</li><li>Calibrate by showing a stable standing pose, a comfortable squat depth, and a return to standing.</li><li>Each rep must complete your calibrated stand → depth → stand cycle while tracking is active.</li><li>The server accepts only ordered cumulative updates with plausible timing. Network failures can pause a run and require a retry or recalibration.</li></ul></section>
    <section className="legal-card"><h2>Limits</h2><p>Each Viewer may contribute up to <strong>100 accepted reps per channel day</strong>. A normal run targets 20 reps; the final run may be shorter when you are near the daily limit. The reset uses the channel's configured timezone.</p></section>
    <section className="legal-card"><h2>Fair play and moderation</h2><p>Do not fabricate requests, automate counts, share sessions, interfere with the service, or try to bypass the daily cap. Impossible-speed activity is flagged. The broadcaster may revoke suspicious or mistaken contributions, which removes those reps from the Community Count and can end that run.</p></section>
    <section className="legal-card legal-note"><h2>No economic value</h2><p><strong>Counts are play points only.</strong> They cannot be sold, transferred, withdrawn, redeemed for money or relied on as proof of exercise. The operator may reset, change or end the experiment.</p></section>
    <section className="legal-card"><h2>Look after yourself</h2><p>Use a clear area, stay within a comfortable range, and stop if you feel pain, dizziness or unusual discomfort. This software is not medical or fitness advice and does not evaluate whether exercise is safe for you.</p></section>
    <div className="legal-actions"><a className="button primary" href={viewerLinks.viewer}>Back to Community Squats</a><a className="button secondary" href={viewerLinks.privacy}>Read the privacy notice</a></div>
    <p className="legal-updated">Last updated: October 29, 2026.</p>
  </main>
  );
}

export function LegalView({page}) {
  return <><header className="topbar"><a className="brand" href={viewerLinks.viewer}><span className="brand-mark">S</span><span>Community Squats</span></a></header>{page === 'privacy' ? <Privacy/> : <Rules/>}</>;
}
