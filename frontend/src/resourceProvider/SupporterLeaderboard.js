export default {
  title: "Top supporters",
  latestTitle: "Latest supporter",
  supportLabel: ({kind, quantity, currency, partial}) => {
    const amount = quantity == null ? null : Number(quantity);
    const prefix = partial ? '≥' : '';
    const formatted = amount == null ? null : prefix + amount.toLocaleString('en-US');
    switch (kind) {
      case 'sub': return formatted ? `${formatted} ${amount === 1 && !partial ? 'sub' : 'subs'}` : 'Sub';
      case 'resub': return formatted ? `${formatted} ${amount === 1 ? 'resub' : 'resubs'}` : 'Resub';
      case 'gift': return formatted ? `${formatted} gift ${amount === 1 && !partial ? 'sub' : 'subs'}` : 'Gift sub';
      case 'bits': return formatted ? `${formatted} Bits` : 'Bits';
      case 'donation': return amount != null && currency
        ? `${prefix}${new Intl.NumberFormat('en-US', {style:'currency', currency}).format(amount)} donation`
        : 'Donation';
      default: return '';
    }
  },
  livePeriodLabel: "This stream",
  previousPeriodLabel: "Last stream",
  weeklyPeriodLabel: "This week",
  monthlyPeriodLabel: "This month",
  rankLabel: (value1) => `Rank ${value1}`,
  positiveSign: "+",
};
