import {createPortal} from 'react-dom';
import {RewardRules} from '../../features/rewardRules/RewardRules.jsx';
import {CloudAccountTopbar} from './CloudAccountTopbar.jsx';
import {useCloudConsole} from '../cloud/useCloudConsole.js';

// The account shell and Camera Studio share a top bar. Only settings has an editor.
export function CloudAccount({pageLabel, panel, settings}) {
  const {snapshot, busy, error, mutate, refresh} = useCloudConsole(false, settings);
  return <>
    <CloudAccountTopbar {...{pageLabel, snapshot, busy, mutate, refresh}}/>
    {panel && snapshot && createPortal(
      <RewardRules key={snapshot.user.id} {...{snapshot, panel, busy, error, mutate}}/>, panel)}
  </>;
}
