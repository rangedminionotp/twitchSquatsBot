import copy from '../resourceProvider/ViewerRewards.js';
import {useState} from 'react';
import {cloudSetupLinks, liveSettingsAnchor} from '../navigation.js';
import {supportIconPath} from '../../../static/control/js/state.js';
import {groupRewardRules} from './cloudConsoleData.js';

const iconPaths = {
  sub: supportIconPath('subs'),
  gift: supportIconPath('gift_subs'),
  bits: supportIconPath('bits'),
  donation: supportIconPath('donation'),
  points: 'M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4z',
};

function RewardIcon({kind}) {
  if (kind === 'fries') return <img className="reward-rule-icon" src="/assets/home-fries.png" alt=""/>;
  return <svg className="reward-rule-icon" aria-hidden="true" viewBox="0 0 24 24">
    <path d={iconPaths[kind === 'pointsQueue' ? 'points' : kind]}/>
  </svg>;
}

const amountFields = {sub:'sub_reps', gift:'gift_reps', bits:'bits_reps', 'bits-bundle':'bits_bundle_reps', points:'reward_reps', fries:'fries_reps'};

export function ViewerRewards({rewards, busy, error, onSave}) {
  const [draft, setDraft] = useState(null);
  const [saved, setSaved] = useState(false);
  const shown = draft?.rules ?? rewards;
  const editing = draft !== null;

  function startEditing() {
    setSaved(false);
    setDraft({rules:rewards, amounts:{}});
  }

  async function save(event) {
    event.preventDefault();
    const changes = Object.fromEntries(draft.rules.flatMap(rule => {
      const value = Number(draft.amounts[rule.id] ?? Math.abs(rule.reps));
      return value === Math.abs(rule.reps) ? [] : [[amountFields[rule.id] ?? rule.id, value]];
    }));
    if (!Object.keys(changes).length || await onSave(changes)) {
      setDraft(null);
      setSaved(true);
    }
  }

  return <section className="viewer-rewards" id={liveSettingsAnchor.slice(1)} aria-labelledby="viewer-rewards-title">
    <header className="viewer-rewards-heading"><h3 id="viewer-rewards-title">{copy.title}</h3>
      {!editing && (rewards.some(rule => !rule.bonus)
        ? <button className="btn btn-text" type="button" disabled={busy} onClick={startEditing}>{copy.editRules}</button>
        : <a className="btn btn-text" href={cloudSetupLinks.rules}>{copy.editRules}</a>)}
    </header>
    <form onSubmit={save}>
    {shown.length ? <table className="channel-reward-rules" aria-labelledby="viewer-rewards-title">
      <thead><tr><th scope="col">{copy.viewerAction}</th><th scope="col">{copy.squats}</th></tr></thead>
      {groupRewardRules(shown).map(group => <tbody key={group[0].id}>
        {group.map(rule => <tr key={rule.id} data-kind={rule.kind}>
          <th scope="row"><span className="reward-rule-action"><RewardIcon kind={rule.kind}/>{copy.rewardLabels[rule.kind](rule)}</span></th>
          <td>{rule.bonus ? copy.bonusAmount(rule.reps) : editing ? <input className="control reward-rate-input" type="number" required
            aria-label={copy.amountLabel(copy.rewardLabels[rule.kind](rule))}
            min={['sub','gift','bits'].includes(rule.kind) ? 0 : 1} max={100000} step={1} disabled={busy}
            value={draft.amounts[rule.id] ?? Math.abs(rule.reps)}
            onChange={event => setDraft({...draft, amounts:{...draft.amounts, [rule.id]:event.target.value}})}/>
            : rule.kind === 'pointsQueue' ? copy.queueAmount(rule.reps) : copy.rewardAmount(rule.reps)}</td>
        </tr>)}
      </tbody>)}
    </table> : <p className="hint">{copy.noSources}</p>}
    {editing && <div className="reward-rate-actions">
      <button type="submit" className="btn btn-primary" disabled={busy}>{copy.saveButton}</button>
      <button type="button" className="btn btn-text" disabled={busy} onClick={() => setDraft(null)}>{copy.cancelButton}</button>
    </div>}
    </form>
    {editing && error && <p role="alert">{error}</p>}
    {saved && <p className="hint" role="status">{copy.savedStatus}</p>}
    {rewards.length > 0 && <a className="btn btn-text" href={cloudSetupLinks.rules}>{copy.settingsLink}</a>}
  </section>;
}
