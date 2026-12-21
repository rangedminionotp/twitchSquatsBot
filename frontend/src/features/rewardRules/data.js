import {editableRules, bonusDraft} from '../../../../static/cloud/rewardMath.mjs';

const paid = ['sub','gift','bits','bits_bundle'];
export const bindings = {reward:'reward_id', fries:'fries_reward_id'};
export const same = (left,right) => JSON.stringify(left) === JSON.stringify(right);

export function buildDraft({rules:raw, donations, rules_revision}, includeTips) {
  const rules = editableRules(raw);
  const tips = includeTips ? Object.fromEntries(Object.entries(donations || {}).filter(([key,tip]) =>
    key === 'streamlabs' || tip.token_configured || rules.bonuses.some(row => row.kind === key))) : {};
  const bonuses = bonusDraft(rules.bonuses, new Set(['gift','bits',...Object.keys(tips)]));
  rules.bonuses = bonuses.visible;
  if (rules.trigger_mode === 'legacy') rules.trigger_mode = 'both';
  const legacyBitsOff = rules.bits_enabled !== false && !rules.bits_reps;
  for (const kind of [...paid, ...Object.keys(bindings)]) {
    const key = kind + '_enabled';
    const bound = !bindings[kind] || rules[bindings[kind]];
    const legacyOff = kind === 'bits_bundle' && legacyBitsOff;
    rules[key] = rules[key] !== false && !!bound && rules[kind+'_reps'] > 0 && !legacyOff;
  }
  return {rules, tips, bonuses, rules_revision, raw};
}

export function savePayload(base, {rules,tips}) {
  const result = {...rules, rules_revision:base.rules_revision, tip_rates:{},
    reward_id:rules.reward_id.trim(), fries_reward_id:rules.fries_reward_id.trim(),
    bonuses:base.bonuses.merge(rules.bonuses)};
  const inactive = rules.trigger_mode === 'points' ? paid : rules.trigger_mode === 'paid' ? ['reward'] : [];
  for (const kind of inactive) {
    for (const suffix of ['_unit','_reps','_enabled']) result[kind+suffix] = base.raw[kind+suffix];
    if (bindings[kind]) result[bindings[kind]] = base.raw[bindings[kind]];
  }
  if (rules.trigger_mode === 'points') result.bonuses = base.raw.bonuses;
  else for (const [provider,tip] of Object.entries(tips)) {
    const {unit,squats,currency,rate_enabled} = tip;
    if (!same(tip, base.tips[provider])) result.tip_rates[provider] = {unit,squats,currency,rate_enabled};
  }
  return result;
}

export function accessFor(snapshot) {
  if (!snapshot.events_available) return 'disabled';
  if (snapshot.authorization.state === 'reconnect_required') return 'reconnect';
  return snapshot.event_permissions?.includes('channel:read:redemptions') ? 'granted' : 'authorize';
}

export function presetFor(rewards) {
  const named = title => rewards.filter(item => item.enabled && item.title.trim().toLowerCase() === title);
  const extra = named('extra squats');
  const fries = named('extra fries');
  return extra.length === 1 && fries.length === 1 ? {
    reward_id:extra[0].id, fries_reward_id:fries[0].id, reward_reps:1, fries_reps:1,
    reward_unit:1, fries_unit:1, reward_daily_limit:5, reward_enabled:true, fries_enabled:true,
  } : null;
}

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
