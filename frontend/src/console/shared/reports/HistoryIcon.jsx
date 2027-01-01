import {supportIconPath} from '../../../../../static/control/js/state.js';

const icons = {
  recap:'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM10 8l6 4-6 4Z',
  share:'M12 15V3m-5 5 5-5 5 5M5 11H3v10h18V11h-2',
  link:'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',
  copy:'M10 9h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2ZM5 15a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1',
  lock:'M5 10h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2ZM7 10V7a5 5 0 0 1 10 0v3',
  external:'M14 3h7v7M21 3 11 13M10 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5',
  close:'M6 6l12 12M18 6 6 18',
  activity:'M3 17l6-7 4 4 8-9m-6 0h6v6',
  star:supportIconPath('subs'), gift:supportIconPath('gift_subs'), tip:supportIconPath('donation'),
  bits:'M2 9l5-6h10l5 6-10 12zM2 9h20M10 3 8 9l4 12 4-12-2-6',
  ticket:'M2 5h20v4a3 3 0 0 0 0 6v4H2v-4a3 3 0 0 0 0-6z',
  fries:'M3 9h4a6 6 0 0 0 10 0h4l-2 12H5zM6 9 5 3m5 8V2m4 9V4m4 5 1-7',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
  filters:'M2 6h4m6 0h10M2 18h10m6 0h4M6 6a3 3 0 1 0 6 0 3 3 0 1 0-6 0m6 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  calendar:'M3 5h18v16H3zM7 2v5m10-5v5M3 10h18',
  sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  week:'M3 5h18v16H3zM7 2v5m10-5v5M3 10h18M7 15h10',
  month:'M3 5h18v16H3zM7 2v5m10-5v5M3 10h18M7 14h.2m4.8 0h.2m4.8 0h.2M7 17.5h.2m4.8 0h.2',
  flag:'M5 22V3c5-4 9 4 15 0v11c-6 4-10-4-15 0',
  infinity:'M12 12C9 8 8 6.5 6 6.5a5.5 5.5 0 0 0 0 11c4 0 8-11 12-11a5.5 5.5 0 0 1 0 11c-2 0-3-1.5-6-5.5Z',
  down:'M5 9l7 7 7-7',
  manual:'M4 16 17 3a2.8 2.8 0 0 1 4 4L8 20l-5 1zM14 6l4 4',
  sets:'M2 10v4m3-7v10m3-12v14m0-7h8m0-7v14m3-12v10m3-7v4',
  added:'M12 5v14M5 12h14',
  forgiven:'M5 12h14',
  skipped:'M5 9h14M5 15h14',
  check:'M4 12l5 5L20 6',
  sparkle:'M12 2q1 9 10 10-9 1-10 10Q11 13 2 12 11 11 12 2Z',
};

export function HistoryIcon({name}) {
  return <svg className={'history-icon icon-'+name} aria-hidden="true" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={icons[name]}/>
  </svg>;
}
