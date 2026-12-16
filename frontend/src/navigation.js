const localRoutes = new Map([
  ['/overlay', {view:'overlay'}],
  ['/overlay-refresh', {view:'refresh', background:'transparent'}],
  ['/overlay-key', {view:'refresh', background:'#00ff00'}],
  ['/overlay-magenta-key', {view:'refresh', background:'#ff00ff'}],
]);

export const viewerLinks = {viewer:'/viewer', login:'/viewer/login', privacy:'/privacy', rules:'/rules'};
export const consoleLinks = {legacy:'/control', camera:'/camera-overlay', overlay:'/overlay', live:'/control/react'};
export const cloudLinks = {home:'/', console:'/dashboard', camera:'/camera', settings:'/account', login:'/auth/twitch'};
export const cloudEventLogin = `${cloudLinks.login}?events=1`;
export const setupEventLogin = `${cloudEventLogin}&return=setup`;
export const isOfflinePreview = () => document.body.hasAttribute('data-offline-preview');
export const liveSettingsAnchor = '#live-settings';
export const dailyLimitAnchor = '#daily-reps';

export function accountSettingsHref({pathname, hash, search}) {
  if (pathname === cloudLinks.camera) return `${cloudLinks.settings}?from=camera`;
  if (pathname === cloudLinks.console && hash === '#history') return `${cloudLinks.settings}?from=history`;
  if (pathname === cloudLinks.console && hash === '#integrations') return `${cloudLinks.settings}?from=integrations`;
  if (pathname === cloudLinks.settings) return cloudLinks.settings + search + '#overview';
  return cloudLinks.settings;
}

export function revealCloudSettings(anchor) {
  const target = document.getElementById(anchor.slice(1));
  if (!target) return;
  target.scrollIntoView({block:'start'});
}
export const cloudSetupLinks = {rules:`${cloudLinks.settings}?from=viewer-rewards#reward-rules`, fries:`${cloudLinks.settings}#friesTitle`,
  overlay:consoleSectionHref('integrations', cloudLinks.console)};
export const broadcastSources = [
  ['Camera feed', '/camera-feed', '1280 × 720'],
  ['Squat overlay', '/overlay', '420 × 400'],
  ['Supporter leaderboard', '/overlay?view=leaderboard', '360 × 240'],
  ['Animated cat only', '/overlay?view=cat', '256 × 224'],
];
export const consoleShortcuts = {startPause:' ', undo:'ArrowLeft', add:'ArrowRight', focus:'f'};
export const consoleSections = {live:'Live control', setup:'Setup', rewards:'Rewards', integrations:'Integrations', activity:'Activity', settings:'Settings'};

export function consoleSection(hash, sections = consoleSections) {
  const page = hash.slice(1);
  return Object.hasOwn(sections, page) ? page : 'live';
}

export function consoleSectionHref(page, base = consoleLinks.live) {
  return `${base}${page === 'live' ? '' : `#${page}`}`;
}

export function resolveRoute(pathname, surface, search = '') {
  if (pathname === cloudLinks.console && surface === 'cloud-console') return {view:'cloud-console'};
  if (surface === 'local-overlay' || pathname === '/overlay' || pathname === '/overlay/') {
    const query = new URLSearchParams(search);
    const mode = query.get('leaderboard');
    const panel = query.get('view');
    return {view:'overlay', leaderboard:['auto','off'].includes(mode) ? mode : 'always',
      ...(['leaderboard','cat'].includes(panel) && {panel})};
  }
  if (surface === 'dev-console' && (pathname === '/' || pathname === consoleLinks.live)) return {view:'console'};
  const local = localRoutes.get(pathname.replace(/\/$/, ''));
  if (local) return local;
  if (/^\/overlay\/[^/]+$/.test(pathname)) return {view:'cloud-overlay', endpoint:`/api${pathname}`};
  if (pathname === viewerLinks.privacy) return {view:'privacy'};
  if (pathname === viewerLinks.rules) return {view:'rules'};
  if (pathname === viewerLinks.viewer) return {view:'viewer'};
  if (pathname === consoleLinks.live) return {view:'console'};
  return null;
}
