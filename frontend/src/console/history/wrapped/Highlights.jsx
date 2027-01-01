import {yearlyHighlights} from '../../shared/reports/wrappedReport.js';

export function Highlights({months,daily}) {
  const highlights = yearlyHighlights(months,daily);
  return <dl className="rep-highlights">
    <div><dt>Active days</dt><dd>{highlights.days}</dd></div>
    <div><dt>Best month</dt><dd>{highlights.month}</dd></div>
    <div><dt>Best day</dt><dd>{highlights.day}</dd></div>
  </dl>;
}
