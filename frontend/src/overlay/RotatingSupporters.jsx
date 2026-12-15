import {useOverlayRotation} from './useOverlayRotation.js';
import {showDonations} from '../../../static/cloud/resourceProvider/rewardRules.js';
import copy from '../resourceProvider/SupporterLeaderboard.js';
import {BroadcastSupportPrompt} from './BroadcastSupportPrompt.jsx';
import {SupporterLeaderboard} from './SupporterLeaderboard.jsx';

export function RotatingSupporters({supporters, periods, latest, live}) {
  const boards = [
    [live ? copy.livePeriodLabel : copy.previousPeriodLabel, supporters],
    [copy.weeklyPeriodLabel, periods?.weekly],
    [copy.monthlyPeriodLabel, periods?.monthly],
    [null, latest ? [latest] : null],
  ].filter(([, entries]) => entries?.length);
  const index = useOverlayRotation(boards.length, live);
  if (!boards.length) return <BroadcastSupportPrompt showDonations={showDonations}/>;
  return <div className="broadcast-support-rotation">
    {boards.map(([period, entries], position) => <div
      key={period ?? 'latest'} className="broadcast-support-panel" aria-hidden={position !== index}>
      <SupporterLeaderboard supporters={entries} period={period} latest={period === null}/>
    </div>)}
  </div>;
}
