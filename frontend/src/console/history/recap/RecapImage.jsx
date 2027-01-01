import {ReportCard} from '../export/ReportCard.jsx';
import {drawRecap} from './recapCard.js';
import {completedLabel} from '../../shared/reports/wrappedReport.js';
import {number} from './recapFormat.js';

export function RecapImage({report:r,login,timeZone}) {
  return <ReportCard key={r.id} report={r} login={login} drawCard={drawRecap} wordmark copyImage
    filename={'Exerfries-recap-'+new Date(r.started*1000).toLocaleDateString('sv-SE',{timeZone})+'-'+r.id+'.png'}
    label={['Stream recap',r.date,'@'+login,completedLabel(r.completed),
      number(r.added)+' added',number(r.forgiven)+' forgiven'].join(' · ')}/>;
}
