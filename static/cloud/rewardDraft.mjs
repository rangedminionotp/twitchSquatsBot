import {editableRules, bonusDraft} from './rewardMath.mjs';

const paid = ['sub','gift','bits','bits_bundle'];
export const bindings = {reward:'reward_id', fries:'fries_reward_id'};
export const same = (left,right) => JSON.stringify(left) === JSON.stringify(right);

export function buildDraft({rules:raw, donations, rules_revision}, includeTips, availableProviders) {
  const rules = editableRules(raw);
  const tips = includeTips ? Object.fromEntries(Object.entries(donations || {}).filter(([key,tip]) =>
    availableProviders ? availableProviders.includes(key) :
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

export function missingBinding(values) {
  return Object.keys(bindings).find(kind =>
    !(kind === 'reward' && values.trigger_mode === 'paid') &&
    values[kind+'_enabled'] && !values[bindings[kind]]);
}

export function invalidBundle(values) {
  return !!(values.trigger_mode !== 'points' && values.bits_enabled && values.bits_bundle_enabled &&
    values.bits_bundle_reps && (values.bits_bundle_unit <= values.bits_unit || values.bits_bundle_unit % values.bits_unit));
}

export function rewardError(error) {
  return error.status === 401 ? 'reconnect' : error.code || 'unavailable';
}
