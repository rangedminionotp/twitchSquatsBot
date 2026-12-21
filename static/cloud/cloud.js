import {renderDonations} from './donations.js';
import {showDonations} from './resourceProvider/rewardRules.js';
import {request as cloudRequest, readSettings} from './api.js';
import {drawWrappedSky} from './wrappedSky.js';
import {liveEventsView, permissions} from './liveEvents.mjs';
let csrf = '';
let legacyRewards;
let listenerEnabled = false;
let listenerBusy = false;
let listenerRevision = 0;
let accountId = null;
let ownerRevision = 0;
const $ = id => document.getElementById(id);
const overlay = document.body.classList.contains('overlay');
const accountPanels = Array.from(document.querySelectorAll('[data-account-panel]'))
  .filter(panel => showDonations || panel.dataset.accountPanel !== 'donations');
const accountLinks = document.querySelectorAll('[data-account-nav]');
function showAccountSection() {
  if ($('deleteDialog').open) $('deleteDialog').close();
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
    if (link.dataset.accountNav === activeSection) {
      link.setAttribute('aria-current', 'page');
      document.title = 'Exerfries · ' + link.textContent.trim();
    } else link.removeAttribute('aria-current');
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
  if (!overlay) {
    const state = $('streamState');
    const label = $('streamMetric');
    const known = ['live', 'offline'].includes(stream.state) && stream.stream_id != null && stream.completed != null;
    state.dataset.state = stream.state;
    state.textContent = state.dataset[stream.state] || state.dataset.checking;
    label.textContent = stream.state === 'live' ? label.dataset.live : label.dataset.last;
    $('streamCompleted').textContent = known ? stream.completed : '—';
    $('streamUnit').hidden = !known;
    return;
  }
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

function renderLiveEvents(data) {
  const view = liveEventsView(data);
  const block = $('deleteBlock');
  const reason = view.enabled ? block.dataset.listening :
    data.event_listener.subscriptions?.length ? block.dataset.pending : '';
  if (block.textContent !== reason) {
    block.textContent = reason;
    // A focused navigation link must never turn into a destructive action.
    if ($('deleteDialog').open) $('deleteDialog').close();
  }
  const labels = $('eventPermissions').dataset;
  for (const [id, scope] of Object.entries(permissions)) {
    const state = !view.scopes ? 'unknown' : view.scopes.includes(scope) ? 'granted' : 'missing';
    $(id).dataset.state = state;
    $(id).textContent = labels[state];
  }
  const count = $('permissionCount');
  count.textContent = view.count === null ? count.dataset.unknown :
    count.dataset.count.replace('{count}', view.count).replace('{total}', Object.keys(permissions).length);
  $('event-listener').dataset.tone = view.tone;
  $('event-listener').dataset.enabled = String(view.enabled);
  $('listenerStatus').textContent = view.label;
  $('listenerHelp').textContent = view.help;
  $('eventAuthorize').hidden = !view.authorize;
  $('eventRules').hidden = view.action !== 'rules';
  listenerEnabled = view.enabled;
  const button = $('listenerToggle');
  button.hidden = !['start', 'stop'].includes(view.action);
  button.disabled = button.hidden || listenerBusy;
  button.textContent = view.enabled ? button.dataset.stop : button.dataset.start;
}

// The shell, top bar and rule editor share one account read, including retries.
const subscribers = new Set();
let snapshot = null;
let activeRead;
let refreshTimer, bandwidthPause = 0;
const lastRead = {};
export const settings = {
  subscribe(callback) {
    subscribers.add(callback);
    callback(snapshot);
    return () => subscribers.delete(callback);
  },
  refresh: () => activeRead?.promise ?? refresh(),
  afterChange: refresh,
};

function publish(data) {
  snapshot = data;
  for (const callback of subscribers) callback(data);
}

function showReadStatus(key, retry = false) {
  const message = $('message');
  message.textContent = key ? message.dataset[key] : '';
  $('retrySettings').hidden = !retry;
}

function refresh() {
  // An explicit refresh after a change must not reuse a pre-change response.
  clearTimeout(refreshTimer);
  activeRead?.abort();
  const controller = new AbortController();
  const {signal} = controller;
  const promise = load(signal).finally(() => {
    if (signal.aborted) return;
    activeRead = null;
    if (!document.hidden && $('login').hidden) refreshTimer = setTimeout(refresh, Math.max(10000, bandwidthPause - Date.now()));
  });
  activeRead = {promise, abort: () => controller.abort()};
  return promise;
}

async function load(signal) {
  const requestedRevision = listenerRevision;
  try {
    if (overlay) {
      const data=await cloudRequest('/api' + location.pathname, null, null, {snapshot:lastRead});
      totals(data); streamTotals(data.stream);
      $('message').textContent = 'Overall owed · Twitch stream completed';
    } else {
      const revision = ownerRevision;
      const data = await readSettings('/api/me', {signal, snapshot:lastRead, onRetry() {
        // A brief interruption shouldn't move a form while someone is typing.
        if (!snapshot) showReadStatus('retrying');
      }});
      if (signal.aborted) return;
      csrf = data.csrf;
      if (accountId && accountId!==data.user.id) { csrf=''; location.reload(); return; }
      const firstLoad = accountId === null;
      accountId=data.user.id;
      if (revision === ownerRevision) {
        showRegistration(data.public_registration);
        showBeta(data.can_manage_beta ? data.plan.open_beta : undefined);
        $('platformAccess').hidden = $('betaSettings').hidden && $('registrationSettings').hidden;
      }
      $('login').hidden = true; $('account').hidden = false;
      if (firstLoad) showAccountSection();
      totals(data.user);
      streamTotals(data.stream);
      if (showDonations) renderDonations(data, request, refresh);
      legacyRewards?.update(data);
      const authLabels = {connected:'Twitch authorization verified',checking:'Checking Twitch authorization',temporarily_unavailable:'Twitch verification unavailable · retrying',reconnect_required:'Reconnect Twitch'};
      $('overviewAuthState').textContent = authLabels[data.authorization.state] || 'Authorization status unknown';
      $('overviewAuthState').parentElement.dataset.verified = String(data.authorization.state === 'connected');
      $('settingsHandle').textContent = '@' + data.user.login;
      const avatar = $('settingsAvatar');
      if (data.user.avatar_url?.startsWith('https://') && avatar.getAttribute('src') !== data.user.avatar_url) {
        avatar.src = data.user.avatar_url;
      } else if (!data.user.avatar_url) {
        avatar.hidden = true;
        avatar.removeAttribute('src');
      }
      if (requestedRevision === listenerRevision) renderLiveEvents(data);
      publish(data);
      showReadStatus();
    }
  } catch (error) {
    if (signal?.aborted) return;
    if (error.code === 'bandwidth') {
      bandwidthPause = Date.now() + error.retryMs;
      $('message').textContent = error.message;
      return;
    }
    if (!overlay && (error.status === 401 || error.status === 403)) {
      $('deleteDialog').close();
      csrf = ''; $('account').hidden = true; $('login').hidden = false;
      lastRead.tag = lastRead.data = null;
      publish(null);
      showReadStatus(error.status === 401 ? 'expired' : 'forbidden');
    } else {
      if (overlay) $('message').textContent = error.message + ' · displayed values may be outdated';
      else showReadStatus(snapshot ? 'stale' : 'failed', true);
      if (!overlay && requestedRevision === listenerRevision) {
        $('event-listener').dataset.tone = 'attention';
        $('listenerStatus').textContent = 'Checking';
        $('listenerHelp').textContent = 'Couldn’t refresh the listening status. Retrying shortly.';
        if (!listenerEnabled) $('listenerToggle').hidden = true;
      }
    }
  }
}
if (!overlay) {
  $('retrySettings').onclick = () => {
    showReadStatus('retrying');
    void settings.refresh();
  };
  for (const canvas of document.querySelectorAll('.account-sky')) {
    const sky = canvas.getContext('2d');
    if (sky) drawWrappedSky(sky);
  }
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
  const dialog = $('deleteDialog');
  const confirmDelete = $('confirmDelete');
  $('deleteAccount').onclick = () => {
    const blocked = Boolean($('deleteBlock').textContent);
    $('reviewEvents').hidden = !blocked;
    confirmDelete.hidden = blocked;
    $('deleteError').hidden = true;
    dialog.showModal();
  };
  $('cancelDelete').onclick = () => dialog.close();
  dialog.oncancel = event => {
    if (confirmDelete.disabled) event.preventDefault();
  };
  confirmDelete.onclick = async () => {
    if (!dialog.open || confirmDelete.hidden || confirmDelete.disabled) return;
    confirmDelete.disabled = $('cancelDelete').disabled = true;
    $('deleteError').hidden = true;
    try {
      await request('/api/account/delete', {confirm:'DELETE'});
      location.replace('/');
    } catch (error) {
      $('deleteError').textContent = error.message;
      $('deleteError').hidden = false;
      confirmDelete.disabled = $('cancelDelete').disabled = false;
    }
  };
  if (showDonations) document.querySelector('[data-account-nav="donations"]').hidden = false;
  if (document.body.hasAttribute('data-legacy-rewards')) {
    const {mountLegacyRewards} = await import('./legacyRewards.js');
    legacyRewards = mountLegacyRewards(request, refresh);
  }
  $('listenerToggle').onclick = async () => {
    listenerBusy = true;
    $('listenerToggle').disabled = true;
    try {
      const {listener} = await request('/api/listener', {enabled:!listenerEnabled});
      listenerRevision++;
      listenerEnabled = Boolean(listener.enabled);
      $('listenerToggle').hidden = !listenerEnabled;
      $('listenerToggle').textContent = $('listenerToggle').dataset.stop;
      $('event-listener').dataset.tone = 'attention';
      $('listenerStatus').textContent = 'Checking';
      $('listenerHelp').textContent = '';
      await refresh();
    } catch (error) {
      $('listenerHelp').textContent = error.message;
    } finally {
      listenerBusy = false;
      $('listenerToggle').disabled = $('listenerToggle').hidden;
    }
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
if (overlay) {
  await load();
  setInterval(() => { if (Date.now() >= bandwidthPause) void load(); }, 3000);
} else {
  document.addEventListener('visibilitychange', () => {
    clearTimeout(refreshTimer);
    if (!document.hidden && !activeRead) void refresh();
  });
  if (!document.hidden) void refresh();
}
