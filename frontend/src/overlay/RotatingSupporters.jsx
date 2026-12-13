import {useOverlayRotation} from './useOverlayRotation.js';
import copy from '../resourceProvider/SupporterLeaderboard.js';
import {BroadcastSupportPrompt} from './BroadcastSupportPrompt.jsx';
import {SupporterLeaderboard} from './SupporterLeaderboard.jsx';

export function RotatingSupporters({supporters, periods, live}) {
  const boards = [
    [live ? copy.livePeriodLabel : copy.previousPeriodLabel, supporters],
    [copy.weeklyPeriodLabel, periods?.weekly],
    [copy.monthlyPeriodLabel, periods?.monthly],
  ].filter(([, entries]) => entries?.length);
  const index = useOverlayRotation(boards.length, live);
  if (!boards.length) return <BroadcastSupportPrompt/>;
  const [period, entries] = boards[index];
  return <SupporterLeaderboard supporters={entries} period={period}/>;
}
