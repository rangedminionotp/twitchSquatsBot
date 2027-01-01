import copy from '../../../resourceProvider/console/SettingsView.js';
import {RulePreview} from './RulePreview.jsx';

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
