import copy from '../../../resourceProvider/console/SettingsView.js';
import {supportSources, supportValues} from '../settings/settingsData.js';
import {BroadcastSources} from './BroadcastSources.jsx';
import {SupportRule} from '../settings/SupportRule.jsx';
import {LeagueForm} from './LeagueForm.jsx';

export function IntegrationsView({snapshot, busy, message, save, testLeague}) {
  const data = snapshot?.settings;
  return <div className="stack"><section className="card"><h1>{copy.integrations}</h1><p role="status">{message || (!data ? copy.loadingSettings : '')}</p>
    {data && <form onSubmit={event => { event.preventDefault(); const form = event.currentTarget; save(supportValues(form)); for (const input of form.querySelectorAll('input[type="password"]')) input.value = ''; }}>
      {supportSources.map(([key,title]) => <SupportRule key={key} source={key} title={title} data={data} status={snapshot.support?.[key]}/>)}
      <button className="btn btn-primary" disabled={busy}>{copy.saveSupportRules}</button>
    </form>}</section><BroadcastSources/>{data && <LeagueForm data={data} busy={busy} save={save} testLeague={testLeague}/>}</div>;
}
