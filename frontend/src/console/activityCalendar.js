export const months = Array.from({length:12}, (_,i) =>
  new Date(Date.UTC(2000,i,1)).toLocaleString('en-US',{month:'long',timeZone:'UTC'}));

export function localDay(timeZone, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US',{year:'numeric',month:'2-digit',day:'2-digit',timeZone})
    .formatToParts(now);
  return ['year','month','day'].map(key=>parts.find(part=>part.type===key).value).join('-');
}

export function dateLabel({day,week,month,year}) {
  if (year) return String(year);
  if (week) {
    const monday = new Date(week);
    const sunday = new Date(week);
    sunday.setUTCDate(sunday.getUTCDate()+6);
    const label = new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
    const end = monday.getUTCMonth()===sunday.getUTCMonth() ? sunday.getUTCDate() : label.format(sunday);
    return label.format(monday)+'–'+end;
  }
  if (!day && !month) return 'All dates';
  return new Intl.DateTimeFormat('en-US',{
    year:'numeric',month:day ? 'short' : 'long',day:day ? 'numeric' : undefined,timeZone:'UTC',
  }).format(new Date(day || month+'-01'));
}

export function calendarDays(year, month) {
  const offset = new Date(Date.UTC(year,month-1,1)).getUTCDay();
  const length = new Date(Date.UTC(year,month,0)).getUTCDate();
  return Array.from({length:offset+length},(_,i)=> i<offset ? null : i-offset+1);
}
