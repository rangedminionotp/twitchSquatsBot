import {createRoot} from 'react-dom/client';
import {lazy, Suspense} from 'react';
import {resolveRoute} from './shared/navigation/navigation.js';

const ConsoleApp = lazy(() => import('./console/local/LocalConsole.jsx'));
const ViewerApp = lazy(() => import('./viewer/ViewerApp.jsx'));
const OverlayApp = lazy(() => import('./overlay/OverlayApp.jsx'));
const CloudAccount = lazy(async () => {
  const {CloudAccount} = await import('./console/account/CloudAccount.jsx');
  // Reuse the native module already loaded by settings. Camera Studio has no settings shell.
  const shell = '/assets/cloud.js';
  const {settings} = document.getElementById('account') ? await import(/* @vite-ignore */ shell) : {};
  return {default: props => <CloudAccount {...props} settings={settings}/>};
});
const CloudConsole = lazy(() => import('./console/CloudConsole.jsx').then(m => ({default:m.CloudConsole})));
const LegalView = lazy(() => import('./legal/LegalView.jsx').then(m => ({default:m.LegalView})));
const PublicLeaderboard = lazy(() => import('./console/leaderboard/PublicLeaderboard.jsx').then(m => ({default:m.PublicLeaderboard})));

function render(target, content) {
  // Keep the server-rendered overlay visible until its first real frame.
  createRoot(target).render(<Suspense fallback={null}>{content}</Suspense>);
}

const accountTopbar = document.getElementById('account-topbar-root');
if (accountTopbar) {
  const panel = document.body.hasAttribute('data-legacy-rewards') ? null : document.getElementById('reward-rules');
  render(accountTopbar, <CloudAccount pageLabel={accountTopbar.dataset.pageLabel} panel={panel}/>);
}

const mount = document.getElementById('react-root');
const route = resolveRoute(location.pathname, mount?.dataset.surface, location.search);
if (mount && route?.view === 'public-leaderboard') {
  render(mount, <PublicLeaderboard endpoint={route.endpoint}/>);
} else if (mount && route) {
  if (route.view === 'console' || route.view === 'cloud-console') document.body.dataset.authView = 'dashboard';
  if (route.background) document.documentElement.style.setProperty('--page-background', route.background);
  const fallback = document.getElementById('legacy-overlay');
  if (fallback) {
    const observer = new MutationObserver(() => {
      if (mount.firstElementChild) {
        observer.disconnect();
        fallback.remove();
      }
    });
    observer.observe(mount, {childList:true});
  }
  const legal = route.view === 'privacy' || route.view === 'rules';
  render(mount, route.view === 'cloud-console' ? <CloudConsole/> : route.view === 'console' ? <ConsoleApp/> : route.view === 'viewer' ? <ViewerApp/> : legal ? <LegalView page={route.view}/> : <OverlayApp route={route}/>);
}
