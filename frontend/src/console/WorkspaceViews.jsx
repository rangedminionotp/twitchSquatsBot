import {consoleLinks, consoleSectionHref} from '../navigation.js';

export function SetupView({data, busy, message, save}) {
  return <section className="card"><h1>Setup</h1>
    {!data ? <p role="status">{message || 'Checking setup…'}</p> : <>
      <ol>
        <li>{data.connected ? `Connected as ${data.username || 'your account'}` : <a href={consoleLinks.legacy}>Connect Twitch in the full control panel</a>}</li>
        <li>{data.triggers ? 'Selected triggers are listening' : <a href={consoleSectionHref('rewards')}>Choose a Channel Points reward</a>}</li>
        <li><a href={consoleLinks.camera} target="_blank" rel="noopener">Check camera framing</a><label><input type="checkbox" checked={data.camera} disabled={busy} onChange={event => save({setup_camera_confirmed:event.target.checked ? '1' : '0'})}/> I can see myself in the camera</label></li>
        <li><a href={consoleLinks.overlay} target="_blank" rel="noopener">Open the OBS overlay</a><label><input type="checkbox" checked={data.obs} disabled={busy} onChange={event => save({setup_obs_confirmed:event.target.checked ? '1' : '0'})}/> I can see the overlay in OBS</label></li>
      </ol>
      <button className="btn btn-primary" disabled={busy || ![data.connected, data.triggers, data.camera, data.obs].every(Boolean)} onClick={() => save({setup_dismissed:'1'})}>Finish setup</button>
      <p className="hint" role="status">{message}</p>
    </>}
  </section>;
}

export function RewardsView({rewards, selection, setSelection, connected, busy, message, save, reload}) {
  return <section className="card" aria-labelledby="rewards-title">
    <h1 id="rewards-title">Rewards</h1><p className="hint">Choose which Channel Points redemption adds a challenge to the queue.</p>
    <form onSubmit={event => { event.preventDefault(); void save(); }}>
      <label htmlFor="reward-choice">Channel Points reward</label>
      <select className="control" id="reward-choice" value={selection} onChange={event => setSelection(event.target.value)} disabled={busy || !connected}>
        <option value="">No reward selected</option>
        {!!selection && !rewards.some(reward => reward.id === selection) && <option value={selection}>Saved reward unavailable</option>}
        {rewards.map(reward => <option key={reward.id} value={reward.id}>{reward.title} ({reward.cost} points)</option>)}
      </select>
      <div className="actions"><button className="btn btn-primary" disabled={busy || !connected}>Save reward</button><button className="btn btn-secondary" type="button" disabled={busy} onClick={reload}>Refresh rewards</button></div>
    </form>
    <p className="hint" role="status">{message}</p>
  </section>;
}

function ActivityRows({entries, empty}) {
  return entries.length ? <ul>{entries.map((row, i) => <li key={`${row.when}-${row.title}-${i}`}><strong>{row.title} · {new Date(row.when).toLocaleTimeString()}</strong><p className="hint">{row.text}</p></li>)}</ul> : <p className="hint">{empty}</p>;
}

export function ActivityView({counters, events, error, loading}) {
  return <section className="card" aria-labelledby="activity-title">
    <h1 id="activity-title">Activity</h1>
    {error && <p role="status">{error}</p>}
    {loading ? <p role="status">Loading activity…</p> : <>
      <h2>Counter activity</h2><ActivityRows entries={counters} empty="No counter activity recorded yet."/>
      <h2>Support events</h2><ActivityRows entries={events} empty="No support events received since startup."/>
    </>}
  </section>;
}
