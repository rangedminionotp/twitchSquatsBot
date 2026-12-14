import copy from '../resourceProvider/CloudConsole.js';
import {cloudLinks, consoleSectionHref} from '../navigation.js';
import {ConsoleTopbar} from './ConsoleTopbar.jsx';
import {useCloudConsole} from './useCloudConsole.js';

export function CloudAccountTopbar({pageLabel}) {
  const {snapshot, busy, mutate, refresh} = useCloudConsole();
  const account = {
    connected: !!snapshot,
    username: snapshot?.user.login,
    avatar: snapshot?.user.avatar_url,
    canDisconnect: !!snapshot,
  };

  return <ConsoleTopbar page="" pageLabel={pageLabel} account={account} base={cloudLinks.console} sections={copy.sections}
    signOut busy={busy} authorization={snapshot?.authorization?.state}
    eventsAvailable={snapshot?.events_available} onRetry={refresh}
    onDisconnect={() => mutate('/api/logout', {})}
    onNavigate={section => location.assign(consoleSectionHref(section, cloudLinks.console))}/>;
}
