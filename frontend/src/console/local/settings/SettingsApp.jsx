import {SettingsView} from './SettingsView.jsx';
import {useSettings} from './useSettings.js';

export function SettingsApp() { return <SettingsView {...useSettings()}/>; }
