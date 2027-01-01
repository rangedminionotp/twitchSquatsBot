import {cloudLinks, isOfflinePreview, setupEventLogin} from '../../../shared/navigation/navigation.js';

const permissions = [
  ['channel:read:subscriptions','Subscriptions & gift subs'],
  ['bits:read','Bits'],
  ['channel:read:redemptions','Channel Points'],
];

export function Permissions({granted}) {
  if (isOfflinePreview()) return <>
    <p className="hint">This preview uses sample data. Connect your Twitch channel on exerfries.onrender.com. Preview settings stay here.</p>
    <div className="setup-actions">
      <a className="btn btn-primary" href={setupEventLogin}>Authorize Twitch on live site ↗</a>
    </div>
  </>;
  return <>
    <dl className="setup-permissions">
      {permissions.map(([scope,name])=><div key={scope}>
        <dt>{name}</dt><dd>{granted.includes(scope) ? 'Granted' : 'Not granted'}</dd>
      </div>)}
    </dl>
    <div className="setup-actions">
      <a className="setup-more" href={cloudLinks.settings+'/live-events#twitch-permissions'}>Permission details ↗</a>
      <a className="btn btn-secondary" href={setupEventLogin}>Reauthorize Twitch ↗</a>
    </div>
  </>;
}
