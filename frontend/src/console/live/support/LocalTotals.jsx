import copy from '../../../resourceProvider/console/ConsoleView.js';
import {sessionSupportData} from '../../local/data.js';
import {StreamSupportView} from './StreamSupportView.jsx';

export function LocalTotals({stats}) {
  const {added, viewers} = sessionSupportData(stats);
  return <><section id="liveTotals"><div className="stat-grid">
    <div className="stat"><span>{copy.totalOwed}</span><strong>{stats?.owed_squats ?? copy.emptyValue}</strong></div>
    <div className="stat"><span>{copy.completed}</span><strong>{stats?.stream_status === 'live' ? stats.completed_squats : copy.emptyValue}</strong></div>
    <div className="stat"><span>{copy.added}</span><strong>{added == null ? copy.emptyValue : `+${added}`}</strong></div>
    <div className="stat"><span>{copy.lastStream}</span><strong>{stats?.last_stream_completed ?? copy.emptyValue}</strong></div>
  </div></section><StreamSupportView viewers={viewers} added={added}/></>;
}
