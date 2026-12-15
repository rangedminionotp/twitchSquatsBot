const monthFormat = new Intl.DateTimeFormat('en-US', {month:'long'});

export function calendarMonths(months) {
  return months.map((month, index) => ({
    ...month,
    name: monthFormat.format(new Date(2000, index, 1)),
    active: Boolean(month.completed || month.added || month.forgiven || month.streams),
  }));
}

export function firstSquatLabel({year, completed}) {
  return completed === 1 ? 'First squat of ' + year + '!' : '';
}

export function signedCount(count, negative = false) {
  if (!count) return '0';
  return (negative ? '−' : '+') + count.toLocaleString('en-US');
}

function quantity(count, noun) {
  return count.toLocaleString('en-US') + ' ' + noun + (count === 1 ? '' : 's');
}

export function completedLabel(count) {
  return quantity(count, 'squat') + ' completed';
}

export function supportLabel({streams, contributors}) {
  return [streams && quantity(streams, 'stream'), contributors && quantity(contributors, 'contributor')]
    .filter(Boolean).join(' · ');
}
