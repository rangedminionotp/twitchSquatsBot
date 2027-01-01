import copy from '../../resourceProvider/console/CloudConsole.js';
import {cloudLinks, consoleSectionHref} from '../../shared/navigation/navigation.js';
import {ConsoleTopbar} from '../navigation/ConsoleTopbar.jsx';

export function CloudAccountTopbar({pageLabel, snapshot, busy, mutate, refresh}) {
  const account = {
    connected: !!snapshot,
    username: snapshot?.user.login,
    avatar: snapshot?.user.avatar_url,
    canDisconnect: !!snapshot,
  };

  return <ConsoleTopbar page="" pageLabel={pageLabel} account={account} base={cloudLinks.console} sections={copy.sections}
    signOut busy={busy} authorization={snapshot?.authorization?.state} openBeta={snapshot?.plan?.open_beta}
    alerts={{csrf:snapshot?.csrf,bandwidth:snapshot?.bandwidth,listener:snapshot?.event_listener}}
    eventsAvailable={snapshot?.events_available} onRetry={refresh}
    onDisconnect={() => mutate('/api/logout', {})}
    onNavigate={section => location.assign(consoleSectionHref(section, cloudLinks.console))}/>;
}
