import {IntegrationsView} from './IntegrationsView.jsx';
import {useSettings} from '../settings/useSettings.js';

export function IntegrationsApp() { return <IntegrationsView {...useSettings()}/>; }
