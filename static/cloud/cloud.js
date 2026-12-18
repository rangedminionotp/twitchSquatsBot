import {renderDonations} from './donations.js';
import {showDonations} from './resourceProvider/rewardRules.js';
import {request as cloudRequest} from './api.js';
let csrf = '';
let legacyRewards;
let listenerEnabled = false;
let accountId = null;
let ownerRevision = 0;
const $ = id => document.getElementById(id);
const overlay = document.body.classList.contains('overlay');
const accountPanels = Array.from(document.querySelectorAll('[data-account-panel]'))
  .filter(panel => showDonations || panel.dataset.accountPanel !== 'donations');
const accountLinks = document.querySelectorAll('[data-account-nav]');
function showAccountSection() {
  const anchor = location.hash.slice(1);
  const eventDetail = anchor === 'twitch-permissions' || anchor === 'event-listener';
  const legacy = eventDetail ? 'live-events' : anchor === 'friesTitle' ? 'reward-rules' : anchor;
  const target = Array.from(accountLinks).find(link=>link.dataset.accountNav === legacy);
  if (target || location.pathname === '/account') {
    const hash = target && legacy === anchor ? '' : location.hash;
    history.replaceState(history.state, '', (target?.pathname || '/dashboard/settings') + location.search + hash);
  }
  const section = Array.from(accountLinks).find(link=>link.pathname === location.pathname)?.dataset.accountNav;
  const activeSection = accountPanels.find(panel => panel.dataset.accountPanel === section)?.dataset.accountPanel || 'overview';

  for (const panel of accountPanels) panel.hidden = panel.dataset.accountPanel !== activeSection;
  for (const link of accountLinks) {
    if (link.dataset.accountNav === activeSection) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (activeSection === 'reward-rules') void legacyRewards?.show();
  if (anchor === 'friesTitle') $('friesTitle')?.scrollIntoView();
  if (eventDetail) {
    $(anchor).focus({preventScroll:true});
    $(anchor).scrollIntoView({block:'center'});
  }
}

const request = (path, body) => cloudRequest(path, body, csrf);

function totals(user) {
  $('owed').textContent = user.owed;
  $('lifetime').textContent = user.lifetime;
}
function streamTotals(stream) {
  $('streamCompleted').textContent = stream.state==='checking' || stream.state==='unavailable' ? '—' : stream.completed;
  $('streamState').textContent = {live:'Live',offline:'Offline · last stream retained',checking:'Checking Twitch stream',unavailable:'Twitch unavailable · lifetime still counts'}[stream.state] || 'Checking';
}
function ownerSwitch(id, toggleId, path, field) {
  const toggle = $(toggleId);
  const help = $(id+'Help');
  const status = $(id+'Status');
  function show(enabled) {
    $(id+'Settings').hidden = typeof enabled !== 'boolean';
    if (typeof enabled !== 'boolean') return;
    toggle.checked = enabled;
    help.textContent = enabled ? help.dataset.open : help.dataset.paused;
  }
  toggle.onchange = async () => {
    const enabled = toggle.checked;
    toggle.disabled = true;
    status.textContent = '';
    try {
      const result = await request(path, {enabled});
      show(result[field]);
      status.textContent = status.dataset.saved;
    } catch {
      show(!enabled);
      status.textContent = status.dataset.failed;
    } finally {
      ownerRevision++;
      toggle.disabled = false;
    }
  };
  return enabled => { if (!toggle.disabled) show(enabled); };
}

const showRegistration = !overlay && ownerSwitch('registration','publicRegistration','/api/registration','public_registration');
const showBeta = !overlay && ownerSwitch('beta','openBeta','/api/studio/open-beta','open_beta');

async function refresh() {
  try {
    if (overlay) {
      const data=await request('/api' + location.pathname);
      totals(data); streamTotals(data.stream);
      $('message').textContent = 'Overall owed · Twitch stream completed';
    } else {
      const revision = ownerRevision;
      const data = await request('/api/me'); csrf = data.csrf;
      if (accountId && accountId!==data.user.id) { csrf=''; location.reload(); return; }
      const firstLoad = accountId === null;
      accountId=data.user.id;
      if (revision === ownerRevision) {
        showRegistration(data.public_registration);
        showBeta(data.can_manage_beta ? data.plan.open_beta : undefined);
      }
      $('login').hidden = true; $('account').hidden = false;
      if (firstLoad) showAccountSection();
      totals(data.user);
      streamTotals(data.stream);
      if (showDonations) renderDonations(data, request);
      legacyRewards?.update(data);
      const authLabels = {connected:'Twitch authorization verified',checking:'Checking Twitch authorization',temporarily_unavailable:'Twitch verification unavailable · retrying',reconnect_required:'Reconnect Twitch'};
      $('authState').textContent = authLabels[data.authorization.state] || 'Authorization status unknown';
      $('overviewAuthState').textContent = $('authState').textContent;
      $('settingsHandle').textContent = '@' + data.user.login;
      const avatar = $('settingsAvatar');
      if (data.user.avatar_url?.startsWith('https://') && avatar.getAttribute('src') !== data.user.avatar_url) {
        avatar.src = data.user.avatar_url;
      } else if (!data.user.avatar_url) {
        avatar.hidden = true;
        avatar.removeAttribute('src');
      }
      const labels = $('eventPermissions').dataset;
      for (const [id, scope] of [['permissionSubscriptions','channel:read:subscriptions'],
        ['permissionBits','bits:read'], ['permissionPoints','channel:read:redemptions']]) {
        $(id).textContent = !data.event_permissions || data.authorization.state === 'reconnect_required'
          ? labels.unknown : data.event_permissions.includes(scope) ? labels.granted : labels.missing;
      }
      $('message').textContent = '';
      listenerEnabled = !!data.event_listener.enabled;
      const listenerLabels = {disabled:'Listening off',stopping:'Stopping subscriptions',sync_pending:'Waiting to sync',listening:'Twitch events listening',missing_permission:'Authorize event permissions, then wait for sync',reconnect_required:'Reconnect Twitch',authorization_unavailable:'Checking authorization · retrying',service_unavailable:'Twitch unavailable · retrying',subscription_conflict:'Subscription conflict · needs operator review',rate_limited:'Twitch rate limit · retrying',no_rules:'Select at least one trigger rule',pending_or_attention:'Waiting for Twitch verification · if persistent, stop and re-enable listening',subscription_revoked:'Subscription revoked · review Twitch permissions'};
      $('listenerStatus').textContent = data.events_available ? (listenerLabels[data.event_listener.message] || 'Checking listener') : 'Live events are not enabled on this server.';
      $('eventAuthorize').hidden = !data.events_available;
      $('listenerToggle').disabled = !listenerEnabled && (!data.events_available ||
        !data.event_permissions?.length || data.authorization.state === 'reconnect_required');
      $('listenerToggle').textContent = listenerEnabled ? 'Stop listening' : 'Enable listening';
    }
  } catch (error) {
    if (!overlay && error.status === 401) {
      csrf = ''; $('account').hidden = true; $('login').hidden = false;
      $('message').textContent = 'Sign in to continue. Your session may have expired or Twitch authorization may have been revoked.';
    } else $('message').textContent = error.message + ' · displayed values may be outdated';
  }
}
if (!overlay) {
  $('authorizationCancelled').hidden = new URLSearchParams(location.search).get('authorization') !== 'cancelled';
  $('settingsAvatar').onload = () => { $('settingsAvatar').hidden = false; };
  $('settingsAvatar').onerror = () => { $('settingsAvatar').hidden = true; };
  const params = new URLSearchParams(location.search);
  const from = params.get('from');
  const back = $('backToLive');
  if (from === 'viewer-rewards') {
    back.href = '/#live-settings';
  } else if (['camera','integrations','history','leaderboard'].includes(from)) {
    back.href = {camera:'/camera',integrations:'/streamlabs',history:'/history',leaderboard:'/leaderboard'}[from];
    const returnTo = params.get('returnTo');
    if ((from === 'history' && /^\/(?:dashboard\/)?history(?:\/(?:wrapped|recap))?(?:\?[^#]*)?$/.test(returnTo)) ||
        (from === 'history' && /^\/dashboard\/history\/leaderboard(?:\?[^#]*)?$/.test(returnTo)) ||
        (from === 'leaderboard' && /^\/(?:leaderboard(?:\?[^#]*)?|dashboard(?:\?[^#]*)?#leaderboard)$/.test(returnTo))) {
      back.href = returnTo;
    }
    back.title = back.dataset[from];
    back.setAttribute('aria-label', back.title);
  }
  // Keep the settings form and its unsaved edits mounted when switching panels.
  function navigateAccount() {
    showAccountSection();
    if (!location.hash) window.scrollTo(0, 0);
  }
  const originParams = new URLSearchParams();
  for (const key of ['from','returnTo']) if (params.has(key)) originParams.set(key,params.get(key));
  for (const link of accountLinks) link.search = originParams.toString();
  $('account').addEventListener('click', event=>{
    const link = event.target.closest('a[href]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey ||
        event.altKey || event.shiftKey || link.target || link.origin !== location.origin ||
        !Array.from(accountLinks).some(nav=>nav.pathname === link.pathname)) return;
    event.preventDefault();
    const url = new URL(link.href);
    url.search = originParams.toString();
    if (url.href !== location.href) history.pushState(null,'',url);
    navigateAccount();
  });
  window.addEventListener('popstate', navigateAccount);
  window.addEventListener('hashchange', showAccountSection);
  $('deleteAccount').onclick=async()=>{
    if(!confirm('Permanently delete your cloud counters, queue, saved tokens and overlay links? This cannot be undone from this app.'))return;
    try{await request('/api/account/delete',{confirm:'DELETE'});location.replace('/');}
    catch(error){$('message').textContent=error.message;}
  };
  if (showDonations) document.querySelector('[data-account-nav="donations"]').hidden = false;
  if (document.body.hasAttribute('data-legacy-rewards')) {
    const {mountLegacyRewards} = await import('./legacyRewards.js');
    legacyRewards = mountLegacyRewards(request, refresh);
  }
  $('listenerToggle').onclick = async () => {
    $('listenerToggle').disabled = true;
    try { await request('/api/listener', {enabled:!listenerEnabled}); await refresh(); }
    catch (error) { $('listenerStatus').textContent = error.message; $('listenerToggle').disabled = false; }
  };
  function showAdjustment(editing) {
    $('counter').hidden = !editing;
    $('adjustOwed').setAttribute('aria-expanded', String(editing));
    if (editing) {
      $('newOwed').value = $('owed').textContent;
      $('owedStatus').textContent = '';
      $('newOwed').focus();
    } else $('adjustOwed').focus();
  }
  $('adjustOwed').onclick = () => showAdjustment($('counter').hidden);
  $('cancelOwed').onclick = () => showAdjustment(false);
  $('counter').onsubmit = async event => {
    event.preventDefault();
    try {
      totals((await request('/api/owed', {owed:Number($('newOwed').value)})).user);
      $('owedStatus').textContent = $('owedStatus').dataset.saved;
      showAdjustment(false);
    } catch (error) { $('owedStatus').textContent = error.message; }
  };
  $('logout').onclick = async () => {
    try { await request('/api/logout', {}); location.replace('/'); }
    catch (error) { $('message').textContent = error.message; }
  };
}
await refresh();
setInterval(refresh, overlay ? 3000 : 10000);
