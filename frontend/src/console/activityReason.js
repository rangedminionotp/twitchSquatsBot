const units = {
  'channel.channel_points_custom_reward_redemption.add': 'redemption',
  'channel.subscribe': 'sub',
  'channel.subscription.message': 'resub',
  'channel.subscription.gift': 'gift sub',
  'channel.cheer': 'Bit',
};

export function eventIcon({source, amount, event, reward_kind}) {
  if (source === 'channel.subscription.gift') return 'gift';
  if (source === 'channel.cheer') return 'bits';
  if (source === 'channel.channel_points_custom_reward_redemption.add') {
    return reward_kind === 'fries' || amount < 0 || (!reward_kind && event === 'Feed the cat') ? 'fries' : 'ticket';
  }
  if (source === 'streamlabs' || source === 'streamelements') return 'tip';
  return 'star';
}

// Only show an equation when every captured tier reconciles with the receipt.
// Older receipts, bundles and partial forgiveness retain the saved rule.
export function activityCalculation({amount, quantity, reason}) {
  if (!quantity || amount <= 0) return null;
  let base = 0, bonus = 0, equation = '';
  for (const rule of reason.split(' · ')) {
    const match = /^Every (\d+(?:\.\d+)?)(?: [A-Z]{3})? → \+(\d+)( bonus)?$/.exec(rule);
    if (!match) return null;
    const [,unit,rate,extra] = match;
    const scale = Math.max(...[String(quantity), unit].map(n=>n.split('.')[1]?.length || 0));
    const integer = n=>Math.round(Number(n) * 10 ** scale);
    if (!Number.isSafeInteger(integer(quantity)) || !Number.isSafeInteger(integer(unit)) || !integer(unit)) return null;
    const times = Math.floor(integer(quantity) / integer(unit));
    if (extra) bonus += times * Number(rate);
    else {
      base = times * Number(rate);
      equation = times.toLocaleString('en-US')+' × '+rate+' = '+base.toLocaleString('en-US')+' base';
    }
  }
  return amount === base+bonus && bonus > 0 ? {equation, bonus} : null;
}

// Format the saved rule without consulting the broadcaster's current settings.
export function activityReason({source, reason, amount}) {
  const parts = reason.split(' · ');
  const note = amount === 0 ? parts.shift() : '';
  const detail = parts.map(part => {
    const match = /^(?:Every )?(\d+(?:\.\d+)?)( [A-Z]{3})? → ([+−])(\d+)( bonus)?$/.exec(part);
    if (!match) return part;
    const [,count,currency,sign,reps,bonus] = match;
    const unit = units[source];
    if (!unit && !currency) return part;
    const label = currency ? count+currency : Number(count).toLocaleString('en-US')+' '+unit+(count==='1' ? '' : 's');
    return label+' → '+sign+reps+(bonus ? ' bonus' : '')+(reps==='1' ? ' squat' : ' squats');
  }).join(' · ');
  return {note,detail};
}
