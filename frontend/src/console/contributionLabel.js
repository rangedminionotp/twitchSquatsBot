const categories = {
  gift:['gift','gift sub'], sub:['star','sub'], bits:['bits','Bits'],
  points:['ticket','Channel Points redemption'], fries:['fries','redemption'],
  tip:['tip','tip'], other:['activity','other contribution'],
};

export function subscriptionTenure(months) {
  if (!Number.isInteger(months) || months < 1) return '';
  return months === 1 ? '1 month subscribed' : months.toLocaleString('en-US')+' months subscribed';
}

export function contributionLabel({kind,quantity,months}) {
  const [icon,noun] = categories[kind] ?? categories.other;
  const plural = quantity !== 1 && kind !== 'bits' ? 's' : '';
  const prefix = kind === 'fries' ? 'Feed the cat · ' : '';
  const text = quantity == null
    ? (kind === 'gift' ? 'Gift subs' : noun) + ' · Quantity unavailable'
    : prefix + quantity.toLocaleString('en-US') + ' ' + noun + plural;
  const tenure = kind === 'sub' && subscriptionTenure(months);
  return {icon,text:tenure ? text+' · '+tenure : text};
}
