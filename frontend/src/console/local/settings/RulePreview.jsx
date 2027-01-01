import copy from '../../../resourceProvider/console/SettingsView.js';
import {supportSources} from './settingsData.js';

export function RulePreview({run, busy}) {
  return <section className="card"><h2>{copy.rulePreviewTitle}</h2><form onSubmit={event => { event.preventDefault(); run(Object.fromEntries(new FormData(event.currentTarget))); }}>
    <label>{copy.source}<select name="source" className="control">{supportSources.map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    <label>{copy.amount}<input name="amount" className="control" type="number" min="0.01" step="0.01" defaultValue="1" required/></label>
    <label>{copy.currency}<input name="currency" className="control" defaultValue="USD" maxLength="3"/></label>
    <button className="btn btn-secondary" disabled={busy}>{copy.testRule}</button>
  </form></section>;
}
