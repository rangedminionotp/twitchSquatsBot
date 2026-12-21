const localRoutes = new Map([
  ['/overlay', {view:'overlay'}],
  ['/overlay-refresh', {view:'refresh', background:'transparent'}],
  ['/overlay-key', {view:'refresh', background:'#00ff00'}],
  ['/overlay-magenta-key', {view:'refresh', background:'#ff00ff'}],
]);

export const viewerLinks = {viewer:'/viewer', login:'/viewer/login', privacy:'/privacy', rules:'/rules'};
export const consoleLinks = {legacy:'/control', camera:'/camera-overlay', overlay:'/overlay', live:'/control/react'};
export const cloudLinks = {home:'/', console:'/', camera:'/camera', settings:'/dashboard/settings', login:'/auth/twitch'};
export const cloudEventLogin = `${cloudLinks.login}?events=1`;
export const setupEventLogin = `${cloudEventLogin}&return=setup`;
export const isOfflinePreview = () => document.body.hasAttribute('data-offline-preview');
export const liveSettingsAnchor = '#live-settings';
export const dailyLimitAnchor = '#daily-reps';
export const leaderboardSection = 'leaderboard';
const legacyBoard = 'history/leaderboard';
export const wrappedSection = 'history/wrapped';
export const recapSection = 'history/recap';
const dashboardPaths = {
  live:cloudLinks.console, [leaderboardSection]:'/leaderboard', history:'/history',
  [wrappedSection]:'/history/wrapped', [recapSection]:'/history/recap', integrations:'/streamlabs',
};
const legacyPaths = new Map([
  ['/dashboard','live'], ['/dashboard/history','history'], ['/dashboard/history/wrapped',wrappedSection],
  ['/dashboard/history/leaderboard',leaderboardSection], ['/dashboard/streamlabs','integrations'],
]);

export function dashboardSection({pathname, hash=''}) {
  if ((pathname === '/dashboard' || pathname === cloudLinks.console) && hash) {
    const section = hash.slice(1);
    if (section === legacyBoard) return leaderboardSection;
    if (Object.hasOwn(dashboardPaths,section)) return section;
  }
  return legacyPaths.get(pathname) ?? Object.keys(dashboardPaths).find(key=>dashboardPaths[key] === pathname);
}

export function canonicalDashboardHref({pathname, search='', hash=''}) {
  const section = dashboardSection({pathname,hash});
  if (!section) return null;
  // Preserve in-page anchors such as #daily-reps, but drop obsolete route fragments.
  const anchor = hash === '#settings' ? liveSettingsAnchor :
    (hash === '#'+legacyBoard || Object.hasOwn(dashboardPaths,hash.slice(1))) ? '' : hash;
  return dashboardPaths[section] + search + anchor;
}

export function accountSettingsHref({pathname, hash, search}) {
  if (pathname === cloudLinks.camera) return `${cloudLinks.settings}?from=camera`;
  const section = dashboardSection({pathname, hash});
  if (section === leaderboardSection) {
    const params = new URLSearchParams({from:leaderboardSection});
    if (search) params.set('returnTo', consoleSectionHref(section, cloudLinks.console, search));
    return cloudLinks.settings + '?' + params;
  }
  if (section?.startsWith('history')) {
    const params = new URLSearchParams({from:'history'});
    if (section !== 'history' || search) params.set('returnTo', dashboardPaths[section] + search);
    return cloudLinks.settings + '?' + params;
  }
  if (section === 'integrations') return cloudLinks.settings + '?from=integrations';
  if (pathname === '/account' || pathname.startsWith(cloudLinks.settings)) return cloudLinks.settings + search;
  return cloudLinks.settings;
}

export function revealCloudSettings(anchor) {
  const target = document.getElementById(anchor.slice(1));
  if (!target) return;
  target.scrollIntoView({block:'start'});
}
export const cloudSetupLinks = {rules:`${cloudLinks.settings}/rewards?from=viewer-rewards`, fries:`${cloudLinks.settings}/rewards#friesTitle`,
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
  if (page === legacyBoard && Object.hasOwn(sections,leaderboardSection)) return leaderboardSection;
  return Object.hasOwn(sections, page) ? page : 'live';
}

export function consoleSectionHref(page, base = consoleLinks.live, search = '') {
  if (base === cloudLinks.console) {
    return (dashboardPaths[page === legacyBoard ? leaderboardSection : page] ?? base) + search;
  }
  return `${base}${search}${page === 'live' ? '' : `#${page}`}`;
}

export function resolveRoute(pathname, surface, search = '') {
  if (surface === 'public-leaderboard' && /^\/leaderboard\/[a-zA-Z0-9_-]{32}$/.test(pathname)) {
    return {view:'public-leaderboard', endpoint:'/api'+pathname};
  }
  if (surface === 'cloud-console' && dashboardSection({pathname})) return {view:'cloud-console'};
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
