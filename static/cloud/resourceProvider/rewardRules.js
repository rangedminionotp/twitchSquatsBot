const number = value => Number(value).toLocaleString('en-US', {maximumFractionDigits:12});
const providers = {streamlabs:'Streamlabs', streamelements:'StreamElements'};
export const showDonations = true;
export default {
  providers,
  saveUnconfirmed: 'We couldn’t confirm the save. Check your saved rules before trying again.',
  options: {gift:'🎁 Gift subs', bits:'💎 Bits'},
  number,
  unit(kind, value) {
    if (kind === 'bits' || kind === 'bits_bundle') return 'Bits';
    const noun = {gift:'gift sub', sub:'sub', reward:'redemption', fries:'redemption'}[kind];
    return Number(value) === 1 ? noun : noun + 's';
  },
  tipName: source => providers[source] + ' tips',
  bonusEvent(kind, unit, currency) {
    const event = currency ? number(unit) + ' ' + currency + ' · ' + providers[kind]
      : number(unit) + ' ' + this.unit(kind, unit);
    return event + ' at once';
  },
  editLabel: 'Edit bonus',
  every: 'Every',
  bonus: 'bonus',
  eventLabel: 'Bonus event',
  toggleLabel: 'Enable bonus',
  removeLabel: 'Remove bonus',
  extraLabel: 'Bonus squats',
  thresholdLabel: 'Bonus threshold',
  tipLabel: (source, currency) => `Tip · ${providers[source]} (${currency})`,
  tipAmount: label => `Amount per ${label}`,
  tipSquats: label => `Squats per ${label}`,
  tipRate: label => label + ' base rate',
  tipHelp: 'This switch controls the base rate. Manage the connection in Donations.',
  previewOff: 'Rule off',
  previewLimit: 'Daily redemption limit applied',
  previewInvalid: 'Check the rule values',
  invalidQuantity: 'Enter a valid quantity',
  previewBreakdown: (base, bonus) => `${number(base)} base + ${number(bonus)} bonus`,
  previewTip: kind => `＄ ${providers[kind]}`,
  previewResult: total => `${total < 0 ? '−' : total > 0 ? '+' : ''}${number(Math.abs(total))} ${Math.abs(total) === 1 ? 'squat' : 'squats'}`,
  unlinked: 'Preview only · ',
  preview(kind, unit, currency, {base, bonus, total}) {
    const action = kind === 'gift' ? `${number(unit)} gift sub${unit === 1 ? '' : 's'}`
      : kind === 'bits' ? `${number(unit)} Bits` : `${number(unit)} ${currency} tip`;
    return `${action} at once · ${number(total)} squat${total === 1 ? '' : 's'} (${number(base)} + ${number(bonus)} bonus)`;
  },
};
