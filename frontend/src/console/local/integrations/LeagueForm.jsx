import copy from '../../../resourceProvider/console/SettingsView.js';
import {useState} from 'react';
import {leagueValues} from '../settings/settingsData.js';
import {Field} from '../settings/Field.jsx';

const platforms = ['na1','euw1','eun1','kr','jp1','br1','la1','la2','oc1','tr1','ru','ph2','sg2','th2','tw2','vn2'];

const regions = ['americas','europe','asia','sea'];

export function LeagueForm({data, busy, save, testLeague}) {
  const [enabled, setEnabled] = useState(data.riot_check_enabled === '1');
  return <section className="card"><h2>{copy.leagueCheck}</h2><form onSubmit={event => { event.preventDefault(); save(leagueValues(event.currentTarget)); }}>
    <label><input type="checkbox" name="riot_check_enabled" checked={enabled} onChange={event => setEnabled(event.target.checked)}/>{copy.checkLeagueGameState}</label>
    <fieldset disabled={!enabled}>
      <Field name="riot_api_key" label={copy.riotApiKey} data={data} type="password" placeholder={copy.savedKeyPlaceholder}/>
      <label>{copy.riotIds}<textarea className="control" name="riot_accounts" defaultValue={data.riot_accounts}/></label>
      <label>{copy.platform}<select className="control" name="riot_platform_region" defaultValue={data.riot_platform_region}>{platforms.map(value => <option key={value}>{value}</option>)}</select></label>
      <label>{copy.routing}<select className="control" name="riot_routing_region" defaultValue={data.riot_routing_region}>{regions.map(value => <option key={value}>{value}</option>)}</select></label>
    </fieldset>
    <button className="btn btn-primary" disabled={busy}>{copy.saveLeagueSettings}</button><button type="button" className="btn btn-secondary" disabled={busy} onClick={testLeague}>{copy.testAllAccounts}</button>
  </form></section>;
}
