import copy from '../../../resourceProvider/console/WorkspaceViews.js';
import {consoleLinks, consoleSectionHref} from '../../../shared/navigation/navigation.js';

export function SetupView({data, busy, message, save}) {
  return <section className="card"><h1>{copy.setup}</h1>
    {!data ? <p role="status">{message || copy.checkingSetup}</p> : <>
      <ol>
        <li>{data.connected ? copy.connectedAs(data.username || 'your account') : <a href={consoleLinks.legacy}>{copy.connectionFallback}</a>}</li>
        <li>{data.triggers ? copy.triggerStatus : <a href={consoleSectionHref('rewards')}>{copy.rewardStep}</a>}</li>
        <li><a href={consoleLinks.camera} target="_blank" rel="noopener">{copy.cameraStep}</a><label><input type="checkbox" checked={data.camera} disabled={busy} onChange={event => save({setup_camera_confirmed:event.target.checked ? '1' : '0'})}/>{copy.cameraConfirmation}</label></li>
        <li><a href={consoleLinks.overlay} target="_blank" rel="noopener">{copy.overlayStep}</a><label><input type="checkbox" checked={data.obs} disabled={busy} onChange={event => save({setup_obs_confirmed:event.target.checked ? '1' : '0'})}/>{copy.overlayConfirmation}</label></li>
      </ol>
      <button className="btn btn-primary" disabled={busy || ![data.connected, data.triggers, data.camera, data.obs].every(Boolean)} onClick={() => save({setup_dismissed:'1'})}>{copy.finishSetup}</button>
      <p className="hint" role="status">{message}</p>
    </>}
  </section>;
}
