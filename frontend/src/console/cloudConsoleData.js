import {bonusPreview, editableRules} from '../../../static/cloud/rewardMath.mjs';

export function cloudConsoleData(snapshot) {
  const {user, challenge, queue, stream} = snapshot;
  const active = challenge?.status === 'active';
  const streamerSets = snapshot.can_edit_set_target && snapshot.rules?.trigger_mode !== 'legacy';
  const current = challenge || (!streamerSets && queue[0] ? {...queue[0], id:queue[0].seq} : null);
  const upcoming = (streamerSets ? [] : current?.mode === 'free' ? queue : queue.slice(1))
    .map(item => ({...item, id:item.seq, title:'Channel Points'}));
  return {
    current, upcoming, active, connected:true, username:user.login, avatar:user.avatar_url, canDisconnect:true,
    liftProgress:{reps:user.lifetime, completed:user.last_completed_set},
    canEditSetTarget:snapshot.can_edit_set_target,
    setGoal:snapshot.challenge_templates?.squats?.goal,
    streamerSets,
    mode:active ? (challenge.camera_connected ? 'Tracking' : 'Waiting for camera') : challenge ? 'Paused' : 'Ready',
    // A saved URL alone doesn't mean Camera Studio is publishing.
    cameraFeedUrl:snapshot.camera_publishing === false ? null : snapshot.camera_feed_url,
    desktop:snapshot.desktop,
    stats:{owed_squats:user.owed, stream_status:stream.state, completed_squats:stream.completed,
      daily_reps:snapshot.daily_reps,
      last_stream_completed:stream.state === 'offline' && stream.started ? stream.completed : null},
  };
}

export function cloudQueueAction(challenge, {action, target, autoContinue}, requestId) {
  switch (action) {
    case 'start': return challenge?.mode === 'free'
      ? ['/api/capture/free', {request_id:requestId, target:challenge.target}]
      : ['/api/challenge/start', {request_id:requestId}];
    case 'pause': return ['/api/challenge/pause', {run_id:challenge.id}];
    case 'auto': return ['/api/capture/auto-continue', {run_id:challenge.id, enabled:autoContinue}];
    case 'end': return ['/api/capture/end', {run_id:challenge.id}];
    case 'target': return ['/api/capture/target', {run_id:challenge.id, target}];
    case 'add': return ['/api/capture/free', {request_id:requestId, target, ...(autoContinue && {auto_continue:true})}];
    default: throw new Error('Unsupported cloud command');
  }
}
export function channelRewardRules(rules = {}, donations = {}) {
  const entries = [];
  const limits = tip => tip.per_tip_limit || tip.daily_limit ?
    {per_tip_limit:tip.per_tip_limit, daily_limit:tip.daily_limit} : {};
  const threshold = key => rules[key] > 1 ? {unit:rules[key]} : {};
  if (rules.trigger_mode !== 'points') {
    if (rules.sub_enabled !== false && rules.sub_reps > 0) entries.push({id:'sub', kind:'sub', ...threshold('sub_unit'), reps:rules.sub_reps});
    if (rules.gift_enabled !== false && rules.gift_reps > 0) entries.push({id:'gift', kind:'gift', ...threshold('gift_unit'), reps:rules.gift_reps});
    if (rules.bits_enabled !== false && rules.bits_reps > 0) entries.push({id:'bits', kind:'bits', unit:rules.bits_unit, reps:rules.bits_reps});
    const legacyBitsOff = rules.bits_enabled !== false && !rules.bits_reps;
    if (!legacyBitsOff && rules.bits_bundle_enabled !== false && rules.bits_bundle_reps > 0) {
      entries.push({id:'bits-bundle', kind:'bits', unit:rules.bits_bundle_unit, reps:rules.bits_bundle_reps});
    }
    for (const [provider, settings] of Object.entries(donations)) {
      if (settings.enabled && settings.rate_enabled !== false && settings.squats > 0) entries.push({id:provider, kind:'donation', unit:settings.unit, currency:settings.currency, reps:settings.squats,...limits(settings)});
    }
    (rules.bonuses || []).forEach(({kind, unit, reps, enabled}, index) => {
      if (!enabled) return;
      const tip = donations[kind];
      if (tip && !tip.enabled) return;
      if (!tip && kind !== 'bits' && kind !== 'gift') return;
      entries.push({id:'bonus-' + index, kind:tip ? 'donation' : kind, unit, reps, bonus:true,
        ...(tip ? {currency:tip.currency, provider:kind,...limits(tip)} : {})});
    });
  }
  if (rules.trigger_mode !== 'paid' && rules.reward_enabled !== false && rules.reward_id && rules.reward_reps > 0) {
    entries.push({id:'points', kind:rules.trigger_mode === 'legacy' ? 'pointsQueue' : 'points', ...threshold('reward_unit'), reps:rules.reward_reps});
  }
  if (rules.fries_enabled !== false && rules.fries_reward_id && rules.fries_reps > 0) entries.push({id:'fries', kind:'fries', ...threshold('fries_unit'), reps:-rules.fries_reps});
  return entries;
}

export function dailyTimeZoneLabel(timeZone) {
  return (timeZone || 'UTC').split('/').at(-1).replaceAll('_', ' ');
}

// Display one payout per threshold. The editor always gets the original rates.
function rewardSummary(entries) {
  const {kind, currency} = entries[0];
  const source = kind === 'donation' ? entries[0].provider ?? entries[0].id : kind;
  const base = entries.find(rule => rule.id === source);
  const bundle = entries.find(rule => rule.id === 'bits-bundle');
  const tips = kind === 'donation' ? {[source]:{unit:base?.unit, squats:base?.reps, rate_enabled:!!base,
    per_tip_limit:entries[0].per_tip_limit, daily_limit:entries[0].daily_limit}} : {};
  const rates = {
    [source+'_unit']:base?.unit ?? 1, [source+'_reps']:base?.reps, [source+'_enabled']:!!base,
    bits_bundle_unit:bundle?.unit, bits_bundle_reps:bundle?.reps,
    bonuses:entries.filter(rule => rule.bonus).map(rule => ({...rule, kind:source, enabled:true})),
  };
  const rules = base && bundle ? editableRules(rates) : rates;
  const units = [...new Set(entries.map(rule => Number(rule.unit ?? 1)))].sort((a,b) => a-b);
  return units.map(unit => {
    const payout = bonusPreview(source, unit, rules, tips);
    return {id:source+'-'+unit, kind, unit, currency, reps:payout.total, payout};
  });
}

export function groupRewardRules(rewards, editing = false) {
  const kinds = [ ['sub', 'gift'], ['bits'], ['donation'], ['points', 'pointsQueue', 'fries'] ];
  const groups = kinds.map(group => rewards.filter(rule => group.includes(rule.kind))).filter(group => group.length);
  if (editing) return groups;
  return groups.map(group => {
    const sources = new Map();
    for (const rule of group) {
      const key = rule.kind === 'donation' ? rule.provider ?? rule.id : rule.kind;
      if (!sources.has(key)) sources.set(key, []);
      sources.get(key).push(rule);
    }
    return [...sources.values()].flatMap(entries =>
      entries.some(rule => rule.bonus || rule.kind === 'bits') ? rewardSummary(entries) : entries);
  });
}
