export const number = x => x == null ? '—' : x.toLocaleString('en-US');

export const signed = (x, sign) => x ? sign + number(x) : '0';

export const leader = (person, sign) => person ? person.viewer + '  ' + signed(person.count, sign) +
  (person.tied ? ' (tie)' : '') : '—';

export const balance = r => number(r.before) + ' → ' + number(r.after);

export function datedRecap({report,timezone}) {
  return report && {...report, date:new Date(report.started*1000)
    .toLocaleDateString('en-US',{timeZone:timezone,dateStyle:'medium'})};
}
