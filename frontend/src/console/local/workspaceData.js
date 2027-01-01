import {selectedTriggers} from '../../../../static/control/js/state.js';

export function setupData(account, diagnostics) {
  const settings = account?.settings || {};
  return {connected:account?.twitch?.state === 'connected', username:settings.broadcaster_login,
    triggers:!!diagnostics && selectedTriggers(settings, diagnostics).ready,
    camera:settings.setup_camera_confirmed === '1', obs:settings.setup_obs_confirmed === '1'};
}

export function rewardSettings(rewards, id) {
  const reward = rewards.find(item => item.id === id);
  if (id && !reward) throw Error('Refresh the reward list and select a reward.');
  return {target_reward_id:id, target_reward_title:reward?.title || ''};
}

export function activityData(data) {
  return {
    counters:(data?.activity || []).map(entry => ({title:entry.kind, when:entry.time, text:`${entry.reason}${entry.amount ? ` · ${entry.amount} reps` : ''}`})),
    events:(data?.events || []).map(entry => ({title:entry.source, when:entry.time * 1000, text:entry.reason})),
  };
}
