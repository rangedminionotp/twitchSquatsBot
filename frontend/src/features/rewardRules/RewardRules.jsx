import {BonusRules} from './BonusRules.jsx';
import {RulePreview} from './preview/RulePreview.jsx';
import {RewardLinks} from './RewardLinks.jsx';
import {Columns} from './fields/Columns.jsx';
import {Icon} from './fields/Icon.jsx';
import {RateRow} from './fields/RateRow.jsx';
import {copy, eventNames} from './resources.js';
import {presetFor, visibleTips} from './model/data.js';
import {useRewardRules, useTwitchRewards} from './hooks/useRewardRules.js';
import {RuleSource} from './RuleSource.jsx';
import {DailyLimit} from './DailyLimit.jsx';

export function RewardRules(props) {
  const {snapshot,panel,busy} = props;
  const editor = useRewardRules(props);
  const twitch = useTwitchRewards(snapshot,panel);
  const {base,draft,change,dirty,links,setLinks} = editor;
  const {rules} = draft;
  const mode = rules.trigger_mode;
  const names = eventNames(rules,twitch.rewards);
  const row = kind => <RateRow key={kind} {...{kind,editor,names}}
    connection={snapshot.donations?.[kind]} worker={snapshot.donation_status?.[kind]}/>;
  const preset = !dirty && mode==='both' && !rules.reward_id && !rules.fries_reward_id && presetFor(twitch.rewards);
  return <>
    <div className="account-row account-mode-row">
      <h1 className="ef-title">{copy.rulesNav}</h1>
      <div className="account-controls">
        {dirty && <button id="discardRules" type="button" aria-label={copy.discardChangesButton} disabled={busy}
          title={copy.discardChangesButton} onClick={()=>editor.reset()}>
          <Icon name="reset"/><span>{copy.discardChangesButton}</span>
        </button>}
        <button id="saveRules" type="submit" form="rules" title={copy.rulesApplyNote}
          disabled={!dirty || busy || editor.stale}>{busy ? copy.savingChanges : copy.saveChangesButton}</button>
      </div>
      <p id="rulesMessage" role="status" data-saved={editor.message===copy.rulesSavedLabel}>
        {!busy && editor.message}
      </p>
    </div>
    <RuleSource {...{mode,change,busy}}/>
    <RulePreview {...{draft,names}}/>
    <form id="rules" inert={busy} onSubmit={editor.save}>
      {mode!=='points' && <div className="ef-card rule-card" id="paidRuleFields">
        <h2 className="ef-heading">{copy.paidModeLabel}</h2><Columns/>
        {['sub','gift','bits'].map(row)}
        {!!base.rules.bits_bundle_reps && row('bits_bundle')}
        {!!base.rules.bits_bundle_reps && rules.bits_enabled && rules.bits_bundle_enabled &&
          <p id="bitsHelp" className="account-muted">{copy.bundleDescription}</p>}
        {visibleTips(draft).map(row)}
      </div>}
      <div className="ef-card rule-card">
        <div className="account-row">
          <h2 className="ef-heading">{copy.pointsModeLabel}</h2>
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
      {snapshot.events_available && !snapshot.event_listener.enabled &&
        <a id="listenerSetup" href="/dashboard/settings/live-events">
          <Icon name="radio"/>{copy.listenerSetupLabel}
        </a>}
    </form>
  </>;
}
