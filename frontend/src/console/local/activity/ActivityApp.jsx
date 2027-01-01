import {ActivityView} from './ActivityView.jsx';
import {useActivity} from '../useWorkspaces.js';

export function ActivityApp() { return <ActivityView {...useActivity()}/>; }
