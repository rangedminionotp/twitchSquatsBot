import {useEffect,useRef} from 'react';
import {bindings} from './model/data.js';
import {copy} from './resources.js';

export function RewardLinks({editor, twitch}) {
  const {status, rewards, retry} = twitch;
  const {links, draft:{rules}, change, focus, setFocus} = editor;
  const group = useRef(null);
  useEffect(() => {
    if (!links || !focus) return;
    const row = group.current.querySelector('[data-kind="'+focus+'"]');
    if (!row) return;
    const picker = row.querySelector('select');
    if (picker.disabled) {
      row.querySelector('details').open = true;
      row.querySelector('input').focus();
    } else picker.focus();
    setFocus(null);
  },[links,focus,setFocus]);
  return <div id="linkedRewards" hidden={!links} ref={group}>
    {status && <div id="rewardAccess">
      <p role="status" id="rewardStatus">{copy.access[status] || copy.rewardUnavailableHelp}</p>
      {['authorize','reconnect'].includes(status)
        ? <a id="rewardAuthorize" className="button" href="/auth/twitch?events=1&return=rewards">{copy.authorizeButton}</a>
        : !['disabled','loading'].includes(status) &&
          <button id="loadRewards" type="button" onClick={retry}>{copy.retryRewardsButton}</button>}
    </div>}
    {Object.entries(bindings).map(([kind,key])=>{
      const fries = kind === 'fries';
      if (!fries && rules.trigger_mode === 'paid') return null;
      const id = fries ? 'friesRewardId' : 'rewardId';
      const picker = kind+'Picker';
      const selected = rewards.some(r=>r.id===rules[key]) ? rules[key] : '';
      const update = e=>change({[key]:e.target.value});
      return <div className="reward-binding" key={kind} data-kind={kind} id={fries?'friesBinding':'pointsBinding'}>
        <label htmlFor={picker}>{fries?copy.friesPickerLabel:copy.rewardPickerLabel}</label>
        <select id={picker} disabled={!rewards.length} value={selected} onChange={update}>
          <option value="">{copy.rewardPlaceholder}</option>
          {rewards.map(reward=><option key={reward.id} value={reward.id}>{reward.title}</option>)}
        </select>
        <details><summary>{copy.manualRewardLabel}</summary>
          <label htmlFor={id}>{fries?copy.friesRewardIdLabel:copy.rewardIdLabel}</label>
          <input id={id} maxLength={100} value={rules[key]} onChange={update}/>
        </details>
      </div>;
    })}
  </div>;
}
