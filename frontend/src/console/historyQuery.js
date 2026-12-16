import {pageOffset, pageSize} from './pagination.js';

function query(params) {
  const value = params.toString();
  return value ? '?' + value : '';
}

export function reviewYear(search) {
  const value = new URLSearchParams(search).get('year');
  return /^(20\d\d|2100)$/.test(value) ? Number(value) : null;
}

export function rankingFilters(search) {
  const params = new URLSearchParams(search);
  const period = params.get('period');
  return {
    period: reviewYear(search) ?? (['today','week','month','all'].includes(period) ? period : 'year'),
    metric: ['feeders','rescuers'].includes(params.get('type')) ? 'forgiven' : 'added',
    search: (params.get('viewer') || '').slice(0,100),
    offset: pageOffset(params),
  };
}

export function rankingQuery({period,metric,search,offset}) {
  const params = new URLSearchParams();
  params.set(typeof period === 'number' ? 'year' : 'period',period);
  params.set('type',metric === 'forgiven' ? 'feeders' : 'challengers');
  if (search) params.set('viewer',search);
  if (offset) params.set('page',offset / pageSize + 1);
  return query(params);
}

function validDay(value) {
  return /^20\d\d-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0,10) === value;
}

export function activityFilters(search, options) {
  const params = new URLSearchParams(search);
  const viewer = (params.get('viewer') || '').slice(0,100);
  const ref = params.get('viewer_ref');
  const day = params.get('day');
  const week = params.get('week');
  const month = params.get('month');
  const year = reviewYear(search);
  const dates = {day:'',month:''};
  if (validDay(day)) dates.day = day;
  else if (validDay(week) && new Date(week).getUTCDay()===1) dates.week = week;
  else if (/^20\d\d-(0[1-9]|1[0-2])$/.test(month)) dates.month = month;
  else if (year) dates.year = year;
  const filter = [...new Set(params.getAll('event').filter(key=>options.some(([id])=>id===key)))];
  return {viewer, viewerRef:viewer && /^[a-f0-9]{24}$/.test(ref) ? ref : '', dates, filter, offset:pageOffset(params)};
}

export function activityQuery({viewer,viewerRef,dates={},filter=[],offset}) {
  const params = new URLSearchParams();
  if (viewer) params.set('viewer',viewer);
  if (viewer && viewerRef) params.set('viewer_ref',viewerRef);
  for (const key of ['day','week','month','year']) if (dates[key]) params.set(key,dates[key]);
  for (const key of filter) params.append('event',key);
  if (offset) params.set('page',offset / pageSize + 1);
  return query(params);
}
