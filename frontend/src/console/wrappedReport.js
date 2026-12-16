const monthFormat = new Intl.DateTimeFormat('en-US', {month:'long'});

export function calendarMonths(months) {
  return months.map((month, index) => ({
    ...month,
    name: monthFormat.format(new Date(2000, index, 1)),
    active: Boolean(month.completed || month.added || month.forgiven || month.streams),
  }));
}

export function firstSquatLabel({completed}) {
  return completed === 1 ? 'First squat of the year!' : '';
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

// Dates are already grouped in the channel's time zone. UTC keeps their grid
// positions independent of the browser's time zone and daylight saving.
export function activityGrid(year, daily = {}) {
  const start = Date.UTC(year,0,1);
  const offset = new Date(start).getUTCDay();
  const count = (Date.UTC(year+1,0,1)-start)/86400000;
  const days = Array.from({length:count},(_,i)=>{
    const date = new Date(start+i*86400000);
    const day = date.toISOString().slice(0,10);
    const reps = daily[day] || 0;
    return {
      day, reps, week:Math.floor((offset+i)/7), weekday:(offset+i)%7,
      monthStart:date.getUTCDate()===1,
      level:reps>=50 ? 4 : reps>=25 ? 3 : reps>=10 ? 2 : reps>0 ? 1 : 0,
    };
  });
  return {days, weeks:days.at(-1).week+1};
}
