import page from '../../../../static/cloud/resourceProvider/index.json';
import labels, {showDonations} from '../../../../static/cloud/resourceProvider/rewardRules.js';

export {showDonations};
export const copy = {...page,...labels,
  conflict:'Reward settings changed elsewhere. Discard this draft to load the latest settings.',
  access:{
    disabled:page.eventsDisabled, authorize:page.rewardPermissionHelp, reconnect:page.rewardReconnectHelp,
    ineligible:page.rewardEligibilityHelp, limited:page.rewardRateHelp, empty:page.rewardEmptyHelp,
    unavailable:page.rewardUnavailableHelp, loading:page.loadingRewardsLabel,
  },
};
export function eventNames(rules, rewards) {
  const title = (id, fallback) => rewards.find(item => item.id === id)?.title || fallback;
  return {sub:page.subscriptionLabel,gift:page.giftLabel,bits:page.bitsPermission,bits_bundle:page.bundleToggleLabel,
    reward:title(rules.reward_id, page.addTitle), fries:title(rules.fries_reward_id, page.friesTitle)};
}
