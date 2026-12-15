import {showDonations} from './rewardRules.js';

export const homeDemo = {
  events: [
    {id:'sub', group:'paid', label:'1 Sub', added:5},
    {id:'gift', group:'paid', label:'1 Gift Sub', added:5},
    {id:'bits', group:'paid', label:'100 Bits', added:3},
    ...(showDonations ? [{id:'tip', group:'paid', label:'$5 Donation', added:10}] : []),
    {id:'reward', group:'points', label:'Selected Channel Point Redeem', added:2},
  ],
  receipt: (label, amount) => `${label} · +${amount} ${amount === 1 ? 'squat' : 'squats'}`,
  feedReceipt: '🍟 You fed the cat. One less squat!',
  fries: 'Chat, can I get fries with that? 🍟',
  completedStatus: completed => `${completed} Done Today`,
  limitedStatus: (completed, limit) => `${completed} / ${limit} Done Today`,
  limitReachedStatus: (completed, limit) => `${completed} / ${limit} Done Today · Daily Limit Reached`,
  invalidLimitStatus: 'Enter a whole number from 0 to 100,000.',
};
