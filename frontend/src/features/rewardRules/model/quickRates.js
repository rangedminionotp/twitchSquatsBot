const amountFields = {sub:'sub_reps', gift:'gift_reps', bits:'bits_reps', 'bits-bundle':'bits_bundle_reps', points:'reward_reps', fries:'fries_reps'};

export function quickRates(rewards, amounts) {
  return Object.fromEntries(rewards.flatMap(rule => {
    if (rule.bonus || amounts[rule.id] == null) return [];
    const value = Number(amounts[rule.id]);
    return value === Math.abs(rule.reps) ? [] : [[amountFields[rule.id] ?? rule.id, value]];
  }));
}
