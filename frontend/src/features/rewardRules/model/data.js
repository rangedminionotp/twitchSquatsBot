import {bindings} from '../../../../../static/cloud/rewardDraft.mjs';
export * from '../../../../../static/cloud/rewardDraft.mjs';

export function visibleTips({rules,tips}) {
  return Object.keys(tips).filter(kind => kind === 'streamlabs' || tips[kind].token_configured ||
    rules.bonuses.some(bonus => bonus.kind === kind));
}

export function previewKinds(draft) {
  const mode = draft.rules.trigger_mode;
  return [...(mode === 'points' ? [] : ['gift','sub','bits']),
    ...(mode === 'paid' ? [] : ['reward']), 'fries', ...(mode === 'points' ? [] : visibleTips(draft))];
}

export function validUnit(value, tip) {
  return tip ? Number(value) >= 0.01 && Number(value) <= 1000000 :
    Number.isInteger(value) && value >= 1 && value <= 100000;
}

export function invalidPreview(kind, {rules,tips}) {
  const tip = tips[kind];
  if (tip?.rate_enabled && (!validUnit(tip.unit,true) || !validUnit(tip.squats))) return true;
  if (bindings[kind] && (rules.reward_daily_limit === '' || rules.reward_daily_limit < 0 ||
      rules.reward_daily_limit > 100000 || !Number.isInteger(rules.reward_daily_limit))) return true;
  const invalid = name => rules[name+'_enabled'] &&
    (!validUnit(rules[name+'_unit']) || !validUnit(rules[name+'_reps']));
  return invalid(kind) || (kind === 'bits' && invalid('bits_bundle')) ||
    rules.bonuses.some(row => row.enabled && row.kind === kind && (!validUnit(row.unit,tip) || !validUnit(row.reps)));
}
