import {SetupView} from './SetupView.jsx';
import {useSetup} from '../useWorkspaces.js';

export function SetupApp() { return <SetupView {...useSetup()}/>; }
