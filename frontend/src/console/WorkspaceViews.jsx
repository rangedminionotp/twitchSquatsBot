import copy from '../resourceProvider/WorkspaceViews.js';
import {consoleLinks, consoleSectionHref} from '../navigation.js';

export function SetupView({data, busy, message, save}) {
  return <section className="card"><h1>{copy.setup}</h1>
    {!data ? <p role="status">{message || copy.checkingSetup}</p> : <>
      <ol>
        <li>{data.connected ? copy.connectedAs(data.username || 'your account') : <a href={consoleLinks.legacy}>{copy.connectionFallback}</a>}</li>
        <li>{data.triggers ? copy.triggerStatus : <a href={consoleSectionHref('rewards')}>{copy.rewardStep}</a>}</li>
        <li><a href={consoleLinks.camera} target="_blank" rel="noopener">{copy.cameraStep}</a><label><input type="checkbox" checked={data.camera} disabled={busy} onChange={event => save({setup_camera_confirmed:event.target.checked ? '1' : '0'})}/>{copy.cameraConfirmation}</label></li>
        <li><a href={consoleLinks.overlay} target="_blank" rel="noopener">{copy.overlayStep}</a><label><input type="checkbox" checked={data.obs} disabled={busy} onChange={event => save({setup_obs_confirmed:event.target.checked ? '1' : '0'})}/>{copy.overlayConfirmation}</label></li>
      </ol>
      <button className="btn btn-primary" disabled={busy || ![data.connected, data.triggers, data.camera, data.obs].every(Boolean)} onClick={() => save({setup_dismissed:'1'})}>{copy.finishSetup}</button>
      <p className="hint" role="status">{message}</p>
    </>}
  </section>;
}

export function RewardsView({rewards, selection, setSelection, connected, busy, message, save, reload}) {
  return <section className="card" aria-labelledby="rewards-title">
    <h1 id="rewards-title">{copy.rewards}</h1><p className="hint">{copy.rewardsDescription}</p>
    <form onSubmit={event => { event.preventDefault(); void save(); }}>
      <label htmlFor="reward-choice">{copy.channelPointsReward}</label>
      <select className="control" id="reward-choice" value={selection} onChange={event => setSelection(event.target.value)} disabled={busy || !connected}>
        <option value="">{copy.rewardPlaceholder}</option>
        {!!selection && !rewards.some(reward => reward.id === selection) && <option value={selection}>{copy.unavailableRewardLabel}</option>}
        {rewards.map(reward => <option key={reward.id} value={reward.id}>{reward.title}{copy.symbol}{reward.cost}{copy.points}</option>)}
      </select>
      <div className="actions"><button className="btn btn-primary" disabled={busy || !connected}>{copy.saveReward}</button><button className="btn btn-secondary" type="button" disabled={busy} onClick={reload}>{copy.refreshRewards}</button></div>
    </form>
    <p className="hint" role="status">{message}</p>
  </section>;
}

function ActivityRows({entries, empty}) {
  return entries.length ? <ul>{entries.map((row, i) => <li key={`${row.when}-${row.title}-${i}`}><strong>{row.title}{copy.symbol2}{new Date(row.when).toLocaleTimeString()}</strong><p className="hint">{row.text}</p></li>)}</ul> : <p className="hint">{empty}</p>;
}

export function ActivityView({counters, events, error, loading}) {
  return <section className="card" aria-labelledby="activity-title">
    <h1 id="activity-title">{copy.activity}</h1>
    {error && <p role="status">{error}</p>}
    {loading ? <p role="status">{copy.loadingActivity}</p> : <>
      <h2>{copy.counterActivity}</h2><ActivityRows entries={counters} empty={copy.emptyCounters}/>
      <h2>{copy.supportEvents}</h2><ActivityRows entries={events} empty={copy.emptySupport}/>
    </>}
  </section>;
}
