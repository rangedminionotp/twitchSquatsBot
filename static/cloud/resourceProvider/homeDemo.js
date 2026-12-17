export const homeDemo = {
  events: [
    {id:'sub', group:'paid', label:'1 Sub', added:5},
    {id:'gift', group:'paid', label:'1 Gift Sub', added:5},
    {id:'bits', group:'paid', label:'100 Bits', added:3},
    {id:'reward', group:'points', label:'Channel Points redemption', added:2},
  ],
  receipt: (label, amount) => `${label} · +${amount} ${amount === 1 ? 'squat' : 'squats'}`,
  feedReceipt: '🍟 You fed the cat. One less squat!',
  repReceipt: '1 squat completed!',
  fries: 'Chat, can I get fries with that? 🍟',
  completedStatus: completed => `${completed} Done Today`,
  limitedStatus: (completed, limit) => `${completed} / ${limit} Done Today`,
  limitReachedStatus: (completed, limit) => `${completed} / ${limit} Done Today · Daily Limit Reached`,
  invalidLimitStatus: 'Enter a whole number from 0 to 100,000.',
};
