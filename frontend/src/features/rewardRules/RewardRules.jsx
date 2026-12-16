import {BonusRules} from './BonusRules.jsx';
import {RulePreview} from './RulePreview.jsx';
import {RewardLinks} from './RewardLinks.jsx';
import {Columns,Icon,NumberField,RateRow} from './RuleFields.jsx';
import {copy,eventNames} from './resources.js';
import {presetFor,visibleTips} from './data.js';
import {useRewardRules,useTwitchRewards} from './useRewardRules.js';

function DailyLimit({editor}) {
  return <div id="rewardDailyLimitGroup">
    <div className="limit-copy">
      <label htmlFor="rewardDailyLimit">{copy.rewardDailyLimitLabel}</label>
      <button type="button" id="limitInfo" aria-label={copy.limitInfoLabel} aria-describedby="rewardDailyLimitHelp">
        <Icon name="info"/>
      </button>
      <div id="rewardDailyLimitHelp" role="tooltip">{copy.rewardDailyLimitHelp} {copy.countingHelp}</div>
      <span className="account-muted">{copy.sharedLimitTitle}</span>
    </div>
    <NumberField id="rewardDailyLimit" min={0} aria-describedby="rewardDailyLimitHelp"
      value={editor.draft.rules.reward_daily_limit} onValue={value=>editor.change({reward_daily_limit:value})}/>
  </div>;
}

export function RewardRules(props) {
  const {snapshot,panel,busy} = props;
  const editor = useRewardRules(props);
  const twitch = useTwitchRewards(snapshot,panel);
  const {base,draft,change,dirty,links,setLinks} = editor;
  const {rules} = draft;
  const mode = rules.trigger_mode;
  const names = eventNames(rules,twitch.rewards);
  const row = kind => <RateRow key={kind} {...{kind,editor,names}}/>;
  const preset = !dirty && mode==='both' && !rules.reward_id && !rules.fries_reward_id && presetFor(twitch.rewards);
  return <>
    <div className="account-row account-mode-row">
      <h1>{copy.rulesNav}</h1>
      <div className="account-controls">
        {dirty && <button id="discardRules" type="button" aria-label={copy.discardChangesButton} disabled={busy}
          title={copy.discardChangesButton} onClick={()=>editor.reset()}>
          <Icon name="reset"/><span>{copy.discardChangesButton}</span>
        </button>}
        <button id="saveRules" type="submit" form="rules" title={copy.rulesApplyNote}
          disabled={!dirty || busy || editor.stale}>{copy.saveChangesButton}</button>
      </div>
      <p id="rulesMessage" role="status">{editor.message}</p>
    </div>
    <RulePreview {...{draft,names}}/>
    <form id="rules" inert={busy} onSubmit={editor.save}>
      {mode!=='points' && <div className="account-block rule-card" id="paidRuleFields">
        <h2>{copy.paidModeLabel}</h2><Columns/>
        {['sub','gift','bits'].map(row)}
        {!!base.rules.bits_bundle_reps && row('bits_bundle')}
        {!!base.rules.bits_bundle_reps && rules.bits_enabled && rules.bits_bundle_enabled &&
          <p id="bitsHelp" className="account-muted">{copy.bundleDescription}</p>}
        {visibleTips(draft).map(row)}
      </div>}
      <div className="account-block rule-card">
        <div className="account-row">
          <h2>{copy.pointsModeLabel}</h2>
          <button type="button" className="account-text-button" id="manageLinks" aria-controls="linkedRewards"
            aria-expanded={links} onClick={()=>setLinks(!links)}><Icon name="links"/>{copy.linkedRewardsLabel}</button>
        </div>
        {base.raw.trigger_mode==='legacy' && base.raw.reward_id &&
          <p id="legacyRulesNotice">{copy.legacyRulesNotice} {!dirty && <button type="submit" id="migrateRules">{copy.saveRulesButton}</button>}</p>}
        <Columns/>
        {mode!=='paid' && row('reward')}
        <div className="account-fries">{row('fries')}</div>
        <RewardLinks {...{editor,twitch}}/>
        <DailyLimit editor={editor}/>
        {preset && <button id="chooseExtraRewards" type="button"
          onClick={()=>{change(preset);setLinks(false);}}>{copy.chooseExtraRewardsButton}</button>}
      </div>
      {mode!=='points' && <BonusRules editor={editor}/>}
      <label className="rule-source">{copy.modeLabel}
        <select id="triggerMode" value={mode} onChange={e=>change({trigger_mode:e.target.value})}>
          {['paid','points','both'].map(key=><option key={key} value={key}>{copy[key+'ModeLabel']}</option>)}
        </select>
      </label>
      {snapshot.events_available && !snapshot.event_listener.enabled &&
        <a id="listenerSetup" href="/dashboard/settings/live-events">{copy.listenerSetupLabel}</a>}
    </form>
  </>;
}
