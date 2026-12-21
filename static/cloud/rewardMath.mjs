// Bonus edits replace the full list. Keep hidden rules at their original positions
// so editing a visible rule doesn't drop or renumber unrelated saved bonuses.
export function bonusDraft(rows, availableKinds) {
  const visible = [];
  const hidden = [];
  rows.forEach((row, index) => {
    if (availableKinds.has(row.kind)) visible.push(row);
    else hidden.push({index, row});
  });
  return {
    visible,
    capacity: 32 - hidden.length,
    merge(edited) {
      const result = [...edited];
      for (const {index, row} of hidden) result.splice(index, 0, row);
      return result;
    },
  };
}

// Translate a legacy total only if the additive representation is lossless.
export function editableRules(rules) {
  const result = {...rules, bonuses: (rules.bonuses || []).map(row => ({...row}))};
  const {bits_bundle_unit: unit, bits_bundle_reps: total} = rules;
  if (!total || result.bonuses.length >= 32) return result;
  const baseOn = rules.bits_enabled !== false;
  const base = baseOn ? unit / rules.bits_unit * rules.bits_reps : 0;
  if (baseOn && (unit % rules.bits_unit || total < base)) return result;
  const enabled = rules.bits_bundle_enabled !== false && (!baseOn || rules.bits_reps > 0);
  if (total > base) result.bonuses.unshift({kind:'bits', unit, reps:total - base, enabled});
  return {...result, bits_bundle_reps:0, bits_bundle_enabled:false};
}

// Divide decimal tip amounts as integers so e.g. 0.30 / 0.10 always pays 3 units.
function batches(amount, unit) {
  if (!(amount > 0 && unit > 0)) return 0;
  /** @returns {[bigint, number]} */
  const parts = value => {
    const [digits, power = 0] = String(value).toLowerCase().split('e');
    return [BigInt(digits.replace('.', '')), (digits.split('.')[1]?.length || 0) - Number(power)];
  };
  const [a, p] = parts(amount);
  const [b, q] = parts(unit);
  return Number(a * 10n ** BigInt(Math.max(0, q-p)) / (b * 10n ** BigInt(Math.max(0, p-q))));
}

export function bonusPreview(kind, amount, rules, tips) {
  let base = 0;
  if (tips[kind]) {
    const tip = tips[kind];
    if (tip.rate_enabled !== false) base = batches(amount, tip.unit) * tip.squats;
  } else {
    let remainder = amount;
    if (kind === 'bits' && rules.bits_bundle_enabled !== false && rules.bits_bundle_reps) {
      base = batches(amount, rules.bits_bundle_unit) * rules.bits_bundle_reps;
      remainder %= rules.bits_bundle_unit;
    }
    if (rules[kind + '_enabled'] !== false) {
      base += batches(remainder, rules[kind + '_unit'] ?? 1) * (rules[kind + '_reps'] ?? 0);
    }
  }
  const bonus = rules.bonuses.filter(row => row.kind === kind && row.enabled)
    .reduce((sum, row) => sum + batches(amount, row.unit) * row.reps, 0);
  const cap = Math.min(tips[kind]?.per_tip_limit || Infinity, tips[kind]?.daily_limit || Infinity);
  if (base + bonus > cap) return {base:Math.min(base,cap), bonus:Math.max(0,cap-base), total:cap, capped:true};
  return {base, bonus, total:base + bonus};
}

// Model a fresh viewer with no previous redemptions or partial batches.
// This is the rule's signed effect, independent of the streamer's actual balance.
export function rulePreview(kind, quantity, rules, tips) {
  const points = kind === 'reward' || kind === 'fries';
  const limit = points && rules.reward_daily_limit;
  const amount = limit ? Math.min(quantity, limit) : quantity;
  const {base, bonus, total, capped} = bonusPreview(kind, amount, rules, tips);
  const enabled = tips[kind] ? tips[kind].rate_enabled : rules[kind + '_enabled'];
  const active = enabled || (kind === 'bits' && rules.bits_bundle_enabled && rules.bits_bundle_reps)
    || rules.bonuses.some(row => row.kind === kind && row.enabled);
  return {base, bonus, total:kind === 'fries' && total ? -total : total,
    limited:amount < quantity || !!capped, off:!active};
}
