
export function repLabel(reps, target) {
  const count = reps.toLocaleString('en-US');
  const hasTarget = Number.isInteger(target) && target > 0;
  const progress = hasTarget ? count+' / '+target.toLocaleString('en-US') : count;
  return progress + ((hasTarget ? target : reps)===1 ? ' rep' : ' reps');
}

export function eventIcon({source, amount, event, reward_kind}) {
  if (source === 'new_year_penalty') return 'sparkle';
  if (source === 'manual-adjustment') return 'manual';
  if (source === 'channel.subscription.gift') return 'gift';
  if (source === 'channel.cheer') return 'bits';
  if (source === 'channel.channel_points_custom_reward_redemption.add') {
    return reward_kind === 'fries' || amount < 0 || (!reward_kind && event === 'Feed the cat') ? 'fries' : 'ticket';
  }
  if (source === 'streamlabs' || source === 'streamelements') return 'tip';
  return 'star';
}

// Use the historical rates, including legacy Bits bundles, never today's rules.
function earnedBonus({amount, quantity, reason}) {
  if (!quantity || amount <= 0 || !reason?.includes(' bonus')) return 0;
  const rules = reason.split(' · ');
  let base = 0, bonus = 0, remaining = quantity;
  if (rules[0] === 'Bundles first') {
    const bundle = /^(\d+) → \+(\d+)$/.exec(rules[1]);
    if (!bundle || !Number(bundle[1])) return 0;
    base = Math.floor(quantity / Number(bundle[1])) * Number(bundle[2]);
    remaining = quantity % Number(bundle[1]);
    rules.splice(0, 2);
  }
  for (const rule of rules) {
    const match = /^Every (\d+(?:\.\d+)?)(?: [A-Z]{3})? → \+(\d+)( bonus)?$/.exec(rule);
    if (!match) return 0;
    const [,unit,rate,extra] = match;
    // Bonus thresholds use the entire event. The base rate uses any remainder.
    const value = extra ? quantity : remaining;
    const scale = Math.max(...[String(value), unit].map(n=>n.split('.')[1]?.length || 0));
    const integer = n=>Math.round(Number(n) * 10 ** scale);
    if (!Number.isSafeInteger(integer(value)) || !Number.isSafeInteger(integer(unit)) || !integer(unit)) return 0;
    const reps = Math.floor(integer(value) / integer(unit)) * Number(rate);
    if (extra) bonus += reps;
    else base += reps;
  }
  return amount === base + bonus ? bonus : 0;
}

export function activityReason(item) {
  const {amount,reason = ''} = item;
  if (item.details?.system) return {note:reason,bonus:0};
  let note = '';
  if (amount === 0) {
    const [status] = reason.split(' · ');
    if (status === 'Waiting for more events' || status === 'Queued challenge') {
      note = reason;
    } else if (status.startsWith('Viewer daily limit reached')) {
      note = 'Daily limit reached';
    } else {
      note = status.includes('→') || status === 'Bundles first' ? '' : status;
    }
  } else if (amount < 0 && reason.endsWith('Limited to squats owed')) {
    note = 'Limited to squats owed';
  }
  return {note, bonus:item.details?.bonus ?? earnedBonus(item)};
}
