import {useEffect, useRef} from 'react';
import {signedCount} from '../../shared/reports/wrappedReport.js';

export function MonthDetails({month, report}) {
  const details = useRef(null);
  useEffect(()=>{ details.current.scrollIntoView({block:'nearest'}); },[]);
  return <div className="month-details" ref={details}>
    <dl>
      <div><dt>Completed</dt><dd>{month.completed.toLocaleString('en-US')}</dd></div>
      <div><dt>Added</dt><dd data-change={month.added > 0 ? 'added' : undefined}>{signedCount(month.added)}</dd></div>
      <div><dt>Forgiven</dt><dd data-change={month.forgiven > 0 ? 'forgiven' : undefined}>{signedCount(month.forgiven,true)}</dd></div>
      {month.streams > 0 && <div><dt>Streams</dt><dd>{month.streams}</dd></div>}
    </dl>
    <small>{report.timezone}</small>
  </div>;
}
