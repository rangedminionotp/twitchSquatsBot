import copy from '../resourceProvider/SettingsView.js';
import {useState} from 'react';
import {leagueValues, supportSources, supportValues} from './settingsData.js';
import {BroadcastSources} from './BroadcastSources.jsx';

function RulePreview({run, busy}) {
  return <section className="card"><h2>{copy.rulePreviewTitle}</h2><form onSubmit={event => { event.preventDefault(); run(Object.fromEntries(new FormData(event.currentTarget))); }}>
    <label>{copy.source}<select name="source" className="control">{supportSources.map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    <label>{copy.amount}<input name="amount" className="control" type="number" min="0.01" step="0.01" defaultValue="1" required/></label>
    <label>{copy.currency}<input name="currency" className="control" defaultValue="USD" maxLength="3"/></label>
    <button className="btn btn-secondary" disabled={busy}>{copy.testRule}</button>
  </form></section>;
}

export function SettingsView({snapshot, health, busy, message, login, connect, rule, save}) {
  const account = snapshot?.settings;
  const connection = health?.health?.connection;
  const listeners = health?.health?.listeners || [];
  return <div className="stack"><section className="card"><h1>{copy.settings}</h1><h2>{copy.twitchAccount}</h2>
    <p>{account?.broadcaster_login || copy.accountFallback}</p>
    <button className="btn btn-primary" disabled={busy || !!login} onClick={connect}>{account?.broadcaster_login ? copy.reconnectTwitch : copy.connectTwitch}</button>
    {login && <p><a href={login.verification_uri} target="_blank" rel="noopener">{copy.continueOnTwitch}</a>{copy.code}<strong>{login.user_code}</strong></p>}
    <p className="hint">{connection?.message || copy.checkingConnection}</p>
    <ul>{listeners.map(listener => <li key={listener.name}>{listener.name}{copy.symbol}{listener.message || listener.state}</li>)}</ul>
    <p role="status">{message}</p>
  </section>{account && <section className="card"><h2>{copy.streamChallengeLimit}</h2>
    <form onSubmit={event => { event.preventDefault(); save(Object.fromEntries(new FormData(event.currentTarget))); }}>
      <label htmlFor="stream-challenge-limit">{copy.channelPointsChallengeRepsPerStream}</label>
      <input id="stream-challenge-limit" className="control" name="stream_challenge_limit" type="number" min="0" max="100000" step="1" defaultValue={account.stream_challenge_limit || '0'} required/>
      <p className="hint">{copy.challengeLimitHelp}</p>
      <button className="btn btn-primary" disabled={busy}>{copy.saveChallengeLimit}</button>
    </form>
  </section>}<section className="card"><h2>{copy.cameraSettings}</h2><p>{copy.cameraInstructions}</p><p>{copy.cameraModeHelp}</p></section><RulePreview run={rule} busy={busy}/></div>;
}

function Field({name, label, data, ...props}) {
  return <label className="field">{label}<input className="control" name={name} defaultValue={props.type === 'password' ? '' : data[name] ?? ''} {...props}/></label>;
}

function SupportRule({source, title, data, status}) {
  const [enabled, setEnabled] = useState(data[`${source}_enabled`] === '1');
  const [bundle, setBundle] = useState(data.bits_bundle_enabled === '1');
  const donation = source === 'streamlabs' || source === 'streamelements';
  return <section><h3>{title}</h3><p className="hint">{status}</p>
    <label><input type="checkbox" name={`${source}_enabled`} checked={enabled} onChange={event => setEnabled(event.target.checked)}/>{copy.enabled}</label>
    <fieldset disabled={!enabled}>
      {source !== 'subs' && <Field data={data} name={`${source}_unit`} label={donation ? copy.donationAmount : copy.bitsPerUnit} type="number" min={donation ? '.01' : '1'} step={donation ? '.01' : '1'} required/>}
      <Field data={data} name={`${source}_squats`} label={copy.squatsOwedPerUnit} type="number" min="1" required/>
      {donation && <><Field data={data} name={`${source}_currency`} label={copy.currency} maxLength={3}/><Field data={data} name={`${source}_token`} label={copy.connectionToken} type="password" autoComplete="new-password" placeholder={data[`${source}_token`] ? copy.savedTokenPlaceholder : copy.tokenPlaceholder}/></>}
      {source === 'streamelements' && <Field data={data} name="streamelements_channel" label={copy.channelId}/>}
      {source === 'bits' && <><label><input type="checkbox" name="bits_bundle_enabled" checked={bundle} onChange={event => setBundle(event.target.checked)}/>{copy.largeCheerBundle}</label>
        <fieldset disabled={!bundle}><Field data={data} name="bits_bundle_unit" label={copy.bitsPerBundle} type="number" min="1" required/><Field data={data} name="bits_bundle_squats" label={copy.squatsPerBundle} type="number" min="1" required/></fieldset></>}
    </fieldset>
  </section>;
}

const platforms = ['na1','euw1','eun1','kr','jp1','br1','la1','la2','oc1','tr1','ru','ph2','sg2','th2','tw2','vn2'];
const regions = ['americas','europe','asia','sea'];
function LeagueForm({data, busy, save, testLeague}) {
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

export function IntegrationsView({snapshot, busy, message, save, testLeague}) {
  const data = snapshot?.settings;
  return <div className="stack"><section className="card"><h1>{copy.integrations}</h1><p role="status">{message || (!data ? copy.loadingSettings : '')}</p>
    {data && <form onSubmit={event => { event.preventDefault(); const form = event.currentTarget; save(supportValues(form)); for (const input of form.querySelectorAll('input[type="password"]')) input.value = ''; }}>
      {supportSources.map(([key,title]) => <SupportRule key={key} source={key} title={title} data={data} status={snapshot.support?.[key]}/>)}
      <button className="btn btn-primary" disabled={busy}>{copy.saveSupportRules}</button>
    </form>}</section><BroadcastSources/>{data && <LeagueForm data={data} busy={busy} save={save} testLeague={testLeague}/>}</div>;
}
