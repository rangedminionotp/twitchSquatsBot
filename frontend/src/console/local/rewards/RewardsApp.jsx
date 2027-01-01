import {RewardsView} from './RewardsView.jsx';
import {useRewards} from '../useWorkspaces.js';

export function RewardsApp() { return <RewardsView {...useRewards()}/>; }
