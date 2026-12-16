const monthFormat = new Intl.DateTimeFormat('en-US', {month:'long'});

export function calendarMonths(months) {
  return months.map((month, index) => ({
    ...month,
    number:index+1,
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

export function yearlyHighlights(months, daily = {}) {
  const active = Object.entries(daily).filter(([,count])=>count>0).sort(([a],[b])=>a.localeCompare(b));
  const bestDay = active.reduce((best,day)=>day[1]>(best?.[1] || 0) ? day : best,null);
  const bestMonth = months.reduce((best,m)=>m.completed>(best?.completed || 0) ? m : best,null);
  const shortDate = new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
  return {
    days:quantity(active.length,'day'),
    month:bestMonth ? bestMonth.name+' · '+quantity(bestMonth.completed,'rep') : '—',
    day:bestDay ? shortDate.format(new Date(bestDay[0]))+' · '+quantity(bestDay[1],'rep') : '—',
  };
}

export const heatRanges = ['0','1–10','11–25','26–50','51+'];

export function dayLevel(reps) {
  return reps>50 ? 4 : reps>25 ? 3 : reps>10 ? 2 : reps>0 ? 1 : 0;
}

export function calendarGroups({year,daily={},daily_changes={}}) {
  const format = new Intl.DateTimeFormat('en-US',{
    weekday:'long',month:'short',day:'numeric',year:'numeric',timeZone:'UTC',
  });
  return Array.from({length:12},(_,month)=>{
    const offset = new Date(Date.UTC(year,month,1)).getUTCDay();
    const length = new Date(Date.UTC(year,month+1,0)).getUTCDate();
    const days = Array.from({length},(_,index)=>{
      const date = new Date(Date.UTC(year,month,index+1));
      const day = date.toISOString().slice(0,10);
      const reps = daily[day] || 0;
      const {added=0,forgiven=0} = daily_changes[day] || {};
      return {
        day, weekday:date.getUTCDay(), week:Math.floor((index+offset)/7), level:dayLevel(reps),
        label:format.format(date), completed:completedLabel(reps),
        changes:signedCount(added)+' added · '+signedCount(forgiven,true)+' forgiven',
      };
    });
    return {name:monthFormat.format(new Date(year,month,1)).slice(0,3), days};
  });
}
