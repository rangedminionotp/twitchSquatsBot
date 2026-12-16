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

// Both entry points share unsaved edits, even when another setup panel is open.
export function useRewardEditor(rewards, busy, error, onSave) {
  const [amounts,setAmounts] = useState({});
  return {rewards,busy,error,onSave,amounts,setAmounts};
}

export function ViewerRewards({editor, onClose}) {
  const {rewards,busy,error,onSave,amounts,setAmounts} = editor;
  const inline = !!onClose;
  const [active,setActive] = useState(false);
  const [saved, setSaved] = useState(false);
  const editing = (active || inline) && rewards.some(rule=>!rule.bonus);

  function startEditing() {
    setSaved(false);
    setActive(true);
  }

  function finish() {
    setAmounts({});
    setActive(false);
    onClose?.();
  }

  async function save(event) {
    event.preventDefault();
    const changes = Object.fromEntries(rewards.flatMap(rule => {
      if (rule.bonus || amounts[rule.id] == null) return [];
      const value = Number(amounts[rule.id]);
      return value === Math.abs(rule.reps) ? [] : [[amountFields[rule.id] ?? rule.id, value]];
    }));
    if (!Object.keys(changes).length || await onSave(changes)) {
      finish();
      setSaved(true);
    }
  }

  return <section className={inline ? 'setup-rewards' : 'viewer-rewards'} id={inline ? undefined : liveSettingsAnchor.slice(1)} aria-label={copy.title}>
    {!inline && <header className="viewer-rewards-heading"><h3 id="viewer-rewards-title">{copy.title}</h3>
      {!editing && (rewards.some(rule => !rule.bonus)
        ? <button className="btn btn-text" type="button" disabled={busy} onClick={startEditing}>{copy.editRules}</button>
        : <a className="btn btn-text" href={cloudSetupLinks.rules}>{copy.editRules}</a>)}
    </header>}
    <form onSubmit={save}>
    {rewards.length ? <table className="channel-reward-rules" aria-label={copy.title}>
      <thead><tr><th scope="col">{copy.viewerAction}</th><th scope="col">{copy.squats}</th></tr></thead>
      {groupRewardRules(rewards, editing).map(group => <tbody key={group[0].id}>
        {group.map(rule => <tr key={rule.id} data-kind={rule.kind} className={rule.payout?.bonus ? 'reward-with-bonus' : undefined}>
          <th scope="row"><span className="reward-rule-action">
            <RewardIcon kind={rule.kind}/>
            <span className="reward-rule-label">
              {copy.rewardLabels[rule.kind](rule)}
              {!!rule.payout?.bonus && <span className="reward-bonus-tag" tabIndex={0}
                aria-label={copy.includesBonus + ' · ' + copy.breakdown(rule.payout)} role="note">
                {copy.includesBonus}
                <span className="reward-breakdown" aria-hidden="true">{copy.breakdown(rule.payout)}</span>
              </span>}
            </span>
          </span></th>
          <td>{rule.bonus ? copy.bonusAmount(rule.reps) : editing ? <><span aria-hidden="true">{rule.reps < 0 ? '−' : '+'} </span><input className="control reward-rate-input" type="number" required
            aria-label={copy.amountLabel(copy.rewardLabels[rule.kind](rule))}
            min={['sub','gift','bits'].includes(rule.kind) ? 0 : 1} max={100000} step={1} disabled={busy}
            value={amounts[rule.id] ?? Math.abs(rule.reps)}
            onChange={event => {setSaved(false); setAmounts({...amounts, [rule.id]:event.target.value});}}/></>
            : rule.kind === 'pointsQueue' ? copy.queueAmount(rule.reps) : copy.rewardAmount(rule.reps)}</td>
        </tr>)}
      </tbody>)}
    </table> : <p className="hint">{copy.noSources}</p>}
    {(inline || editing) && <div className="reward-rate-actions">
      {inline && <a className="setup-more" href={cloudSetupLinks.rules}>Advanced rules ↗</a>}
      {editing && <>
        <button type="button" className="btn btn-text" disabled={busy} onClick={finish}>{copy.cancelButton}</button>
        <button type="submit" className="btn btn-primary" disabled={busy}>{inline ? 'Save' : copy.saveButton}</button>
      </>}
    </div>}
    </form>
    {editing && error && <p role="alert">{error}</p>}
    {saved && <p className="hint" role="status">{copy.savedStatus}</p>}
    {!inline && rewards.length > 0 && <a className="btn btn-text" href={cloudSetupLinks.rules}>{copy.settingsLink}</a>}
  </section>;
}
