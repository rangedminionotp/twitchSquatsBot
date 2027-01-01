import {Icon} from './fields/Icon.jsx';
import {NumberField} from './fields/NumberField.jsx';
import {copy} from './resources.js';

export function DailyLimit({editor}) {
  return <div id="rewardDailyLimitGroup">
    <div className="limit-copy">
      <label htmlFor="rewardDailyLimit">{copy.rewardDailyLimitLabel}</label>
      <button type="button" id="limitInfo" aria-label={copy.limitInfoLabel} aria-describedby="rewardDailyLimitHelp">
        <Icon name="info"/>
      </button>
      <div id="rewardDailyLimitHelp" role="tooltip">{copy.rewardDailyLimitHelp} {copy.countingHelp}</div>
      <span className="account-muted">{copy.sharedLimitTitle} · {copy.limitHint}</span>
    </div>
    <NumberField id="rewardDailyLimit" min={0} aria-describedby="rewardDailyLimitHelp"
      value={editor.draft.rules.reward_daily_limit} onValue={value=>editor.change({reward_daily_limit:value})}/>
  </div>;
}
