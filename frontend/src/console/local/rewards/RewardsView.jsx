import copy from '../../../resourceProvider/console/WorkspaceViews.js';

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
