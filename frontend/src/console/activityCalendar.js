export const months = Array.from({length:12}, (_,i) =>
  new Date(Date.UTC(2000,i,1)).toLocaleString('en-US',{month:'long',timeZone:'UTC'}));

export function channelDayFormatter(timeZone) {
  const format = new Intl.DateTimeFormat('en-US',{year:'numeric',month:'2-digit',day:'2-digit',timeZone});
  return date => {
    const parts = format.formatToParts(date);
    return ['year','month','day'].map(key=>parts.find(part=>part.type===key).value).join('-');
  };
}

export function localDay(timeZone, now = new Date()) {
  return channelDayFormatter(timeZone)(now);
}

export function deviceCalendar() {
  try {
    const timezone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (timezone && /^[A-Za-z0-9_+-]+(?:\/[A-Za-z0-9_+-]+)*$/.test(timezone)) {
      return {timezone,day:localDay(timezone)};
    }
  } catch {
    // Omit the override when the environment doesn't expose an IANA time zone.
  }
  return {timezone:undefined,day:undefined};
}

const monthDay = new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
const weekday = new Intl.DateTimeFormat('en-US',{weekday:'long',timeZone:'UTC'});

export function activityDayLabel(day,today) {
  // Both keys use the same report calendar. Compare calendar days across DST changes.
  const date = new Date(day);
  const daysAgo = (Date.parse(today)-date.getTime()) / 86400000;
  if (daysAgo===0 || daysAgo===1) {
    return {primary:daysAgo===0 ? 'Today' : 'Yesterday', secondary:monthDay.format(date)};
  }
  const primary = day.slice(0,4)===today.slice(0,4) ? monthDay.format(date) : dateLabel({day});
  return {primary,secondary:weekday.format(date)};
}

export function activityZoneLabel(timeZone) {
  const name = timeZoneName => new Intl.DateTimeFormat('en-US',{timeZone,timeZoneName})
    .formatToParts().find(part=>part.type==='timeZoneName')?.value || timeZone;
  const short = name('shortGeneric');
  return {short:short.length>6 ? name('shortOffset') : short, full:name('longGeneric')};
}

export function dateLabel({day='',week='',month='',year=null,start='',end=''}) {
  if (start && end) return new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeZone:'UTC'})
    .formatRange(new Date(start),new Date(end));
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
