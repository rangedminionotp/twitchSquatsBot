import {renderDonations} from './donations.js';
let csrf = '';
let savedRules = null;
let rewards = null;
let loadingRewards = false;
let rewardAccess = null;
let listenerEnabled = false;
let activeChallenge = null;
let accountId = null;
let registrationRevision = 0;
const ruleFields = {reward_id:'rewardId', reward_reps:'rewardReps', sub_reps:'subReps', gift_reps:'giftReps', bits_unit:'bitsUnit', bits_reps:'bitsReps', bits_bundle_unit:'bitsBundleUnit', bits_bundle_reps:'bitsBundleReps', fries_reward_id:'friesRewardId', fries_reps:'friesReps', reward_daily_limit:'rewardDailyLimit'};
const $ = id => document.getElementById(id);
const overlay = document.body.classList.contains('overlay');
let hasOverlayLink = false;
const accountPanels = document.querySelectorAll('[data-account-panel]');
const accountLinks = document.querySelectorAll('[data-account-nav]');
const modeButtons = document.querySelectorAll('[data-rule-mode]');

function showAccountSection() {
  const anchor = location.hash.slice(1);
  const section = anchor === 'friesTitle' ? 'reward-rules' : anchor;
  const activeSection = Array.from(accountPanels).find(panel => panel.dataset.accountPanel === section)?.dataset.accountPanel || 'overview';

  for (const panel of accountPanels) panel.hidden = panel.dataset.accountPanel !== activeSection;
  for (const link of accountLinks) {
    if (link.dataset.accountNav === activeSection) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (activeSection === 'reward-rules' && savedRules) void loadRewards();
  if (anchor === 'friesTitle') $('friesTitle').scrollIntoView();
}

function showOverlayLink({url, legacy} = {}) {
  hasOverlayLink = Boolean(url || legacy);
  const button = $('rotate');
  button.textContent = hasOverlayLink ? button.dataset.resetLabel : button.dataset.createLabel;
  $('overlayUrl').value = url || '';
  $('overlayUrl').hidden = !url;
  $('legacyOverlayHelp').hidden = !legacy;
}

async function request(path, body) {
  const response = await fetch(path, body === undefined ? {cache:'no-store'} : {
    method:'POST', headers:{'Content-Type':'application/json','X-CSRF-Token':csrf}, body:JSON.stringify(body)
  });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error || 'Request failed'), {status:response.status, code:data.code});
  return data;
}
function totals(user) {
  $('owed').textContent = user.owed;
  $('lifetime').textContent = user.lifetime;
}
function streamTotals(stream) {
  $('streamCompleted').textContent = stream.state==='checking' || stream.state==='unavailable' ? '—' : stream.completed;
  $('streamState').textContent = {live:'Live',offline:'Offline · last stream retained',checking:'Checking Twitch stream',unavailable:'Twitch unavailable · lifetime still counts'}[stream.state] || 'Checking';
}
const rewardBindings = [
  ['rewardPicker', 'rewardId', 'pointsRewardName'],
  ['friesPicker', 'friesRewardId', 'friesRewardName'],
];

function updateRewardBindings() {
  for (const [picker, input, name] of rewardBindings) {
    const id = $(input).value.trim();
    const reward = rewards?.find(item => item.id === id);
    $(picker).value = reward ? id : '';
    $(name).textContent = id ? (reward?.title || $('rules').dataset.boundReward) : '';
  }
}

function updateRulesDisplay() {
  const mode = $('triggerMode').value;
  for (const button of modeButtons) button.setAttribute('aria-pressed', String(button.dataset.ruleMode === mode));
  const fries = $('friesEnabled').checked;
  const groups = [
    ['paidRuleFields', mode !== 'points'],
    ['pointsRuleFields', mode !== 'paid'],
    ['friesRuleFields', fries],
    ['rewardDailyLimitGroup', mode !== 'paid' || fries],
  ];
  for (const [id, visible] of groups) {
    const group = $(id);
    group.hidden = !visible;
    for (const input of group.querySelectorAll('input')) input.disabled = !visible;
  }
  $('friesSummary').textContent = '−' + ($('friesReps').value || savedRules.fries_reps) + ' ' +
    $('friesSummary').dataset[Number($('friesReps').value) === 1 ? 'singular' : 'plural'];
  const summary = $('rewardLimitSummary');
  const limit = $('rewardDailyLimit').value;
  summary.textContent = limit && Number(limit) > 0 ? `· ${limit} ${summary.dataset.perViewer}` : `· ${summary.dataset.unlimited}`;
  $('bitsUnitSummary').textContent = `${Number($('bitsUnit').value).toLocaleString('en-US')} Bits`;
  $('bitsBundleSummary').textContent = `${Number($('bitsBundleUnit').value).toLocaleString('en-US')} Bits`;
  updateRewardBindings();
}

function showRewardStatus(code) {
  const status = $('rewardStatus');
  $('rewardAccess').hidden = !code;
  status.textContent = code ? (status.dataset[code] || status.dataset.unavailable) : '';
  $('rewardAuthorize').hidden = !['authorize', 'reconnect'].includes(code);
  $('loadRewards').hidden = !['empty', 'limited', 'unavailable', 'ineligible'].includes(code);
}

function updateRewardAccess(data) {
  const access = !data.events_available ? 'disabled'
    : data.authorization.state === 'reconnect_required' ? 'reconnect'
    : data.event_permissions?.includes('channel:read:redemptions') ? 'granted' : 'authorize';
  if (rewardAccess === access) return;
  rewardAccess = access;
  rewards = null;
  $('chooseExtraRewards').hidden = true;
  for (const [picker] of rewardBindings) {
    const select = $(picker);
    select.replaceChildren(select.options[0]);
    select.disabled = true;
  }
  updateRewardBindings();
  showRewardStatus(access === 'granted' ? '' : access);
  if (!$('reward-rules').hidden) void loadRewards();
}

async function loadRewards() {
  if (rewardAccess !== 'granted' || loadingRewards || rewards?.length || !savedRules) return;
  loadingRewards = true;
  showRewardStatus('loading');
  try {
    const data = await request('/api/rewards');
    if (rewardAccess !== 'granted') return;
    rewards = data.rewards;
    if (!rewards.length) {
      showRewardStatus('empty');
      return;
    }
    for (const [picker] of rewardBindings) {
      const select = $(picker);
      select.replaceChildren(select.options[0], ...rewards.map(reward =>
        new Option(reward.title, reward.id)));
      select.disabled = false;
    }
    updateRewardBindings();
    const named = title => rewards.filter(reward => reward.enabled && reward.title.trim().toLowerCase() === title);
    const squats = named('extra squats');
    const fries = named('extra fries');
    if (squats.length === 1 && fries.length === 1) {
      $('chooseExtraRewards').hidden = false;
      $('chooseExtraRewards').onclick = () => {
        $('rewardId').value = squats[0].id;
        $('friesRewardId').value = fries[0].id;
        $('rewardReps').value = $('friesReps').value = 1;
        $('rewardDailyLimit').value = 5;
        $('triggerMode').value = 'both';
        $('friesEnabled').checked = true;
        updateRulesDisplay();
      };
    }
    showRewardStatus('');
  } catch (error) {
    if (rewardAccess === 'granted') {
      showRewardStatus(error.status === 401 ? 'reconnect' : error.code || 'unavailable');
    }
  } finally {
    loadingRewards = false;
  }
}

function showRegistration(enabled) {
  $('registrationSettings').hidden = typeof enabled !== 'boolean';
  if (typeof enabled !== 'boolean') return;
  $('publicRegistration').checked = enabled;
  const help = $('registrationHelp');
  help.textContent = enabled ? help.dataset.open : help.dataset.paused;
}

async function refresh() {
  try {
    if (overlay) {
      const data=await request('/api' + location.pathname);
      totals(data); streamTotals(data.stream);
      $('message').textContent = 'Overall owed · Twitch stream completed';
    } else {
      const revision = registrationRevision;
      const data = await request('/api/me'); csrf = data.csrf;
      if (accountId && accountId!==data.user.id) { csrf=''; location.reload(); return; }
      const firstLoad = accountId === null;
      accountId=data.user.id;
      if (revision === registrationRevision && !$('publicRegistration').disabled) {
        showRegistration(data.public_registration);
      }
      showOverlayLink(data.overlay_link);
      $('login').hidden = true; $('account').hidden = false;
      if (firstLoad) showAccountSection();
      totals(data.user);
      streamTotals(data.stream);
      renderDonations(data.donations,data.donation_status,request);
      if (!savedRules) {
        savedRules = data.rules;
        for (const [key,id] of Object.entries(ruleFields)) $(id).value = savedRules[key];
        $('triggerMode').value = savedRules.trigger_mode === 'legacy' ? 'both' : savedRules.trigger_mode;
        $('friesEnabled').checked = Boolean(savedRules.fries_reward_id);
        $('legacyRulesNotice').hidden = savedRules.trigger_mode !== 'legacy';
        $('saveRules').disabled = false;
        updateRulesDisplay();
      }
      updateRewardAccess(data);
      $('queue').replaceChildren();
      for (const item of data.queue) {
        const row = document.createElement('li');
        row.textContent = item.viewer + ' · ' + item.done + ' / ' + item.target + ' squats';
        $('queue').append(row);
      }
      if (!data.queue.length) $('queue').textContent = 'No queued redemptions.';
      activeChallenge = data.challenge;
      $('challengeStatus').textContent = activeChallenge
        ? `${activeChallenge.status === 'paused' ? 'Paused' : 'Prepared'} · ${activeChallenge.viewer} · ${activeChallenge.done} / ${activeChallenge.target} · ${activeChallenge.camera_connected ? 'Camera lease connected' : 'Open Camera and select Capture'}`
        : 'No active challenge. Challenges start one at a time.';
      $('challengeStart').textContent = activeChallenge?.status === 'paused' ? 'Resume challenge' : 'Start challenge';
      $('challengeStart').disabled = !data.queue.length || activeChallenge?.status === 'active' || activeChallenge?.mode === 'free';
      $('challengePause').disabled = activeChallenge?.status !== 'active';
      $('freeStart').disabled = !!activeChallenge && (activeChallenge.mode!=='free' || activeChallenge.status==='active');
      $('freeEnd').disabled = activeChallenge?.mode!=='free';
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
      $('listenerSetup').hidden = !data.events_available || listenerEnabled;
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
  $('publicRegistration').onchange = async event => {
    const toggle = event.currentTarget;
    const status = $('registrationStatus');
    const enabled = toggle.checked;
    toggle.disabled = true;
    status.textContent = '';
    try {
      const result = await request('/api/registration', {enabled});
      showRegistration(result.public_registration);
      status.textContent = status.dataset.saved;
    } catch {
      showRegistration(!enabled);
      status.textContent = status.dataset.failed;
    } finally {
      registrationRevision++;
      toggle.disabled = false;
    }
  };
  $('settingsAvatar').onload = () => { $('settingsAvatar').hidden = false; };
  $('settingsAvatar').onerror = () => { $('settingsAvatar').hidden = true; };
  for (const button of modeButtons) {
    button.onclick = () => {
      if (!savedRules) return;
      $('triggerMode').value = button.dataset.ruleMode;
      updateRulesDisplay();
    };
  }
  if (new URLSearchParams(location.search).get('from') === 'viewer-rewards') {
    $('backToLive').href = '/dashboard#live-settings';
  }
  window.addEventListener('hashchange', () => {
    showAccountSection();
    if (location.hash !== '#friesTitle') window.scrollTo(0, 0);
  });
  $('deleteAccount').onclick=async()=>{
    if(!confirm('Permanently delete your cloud counters, queue, saved tokens and overlay links? This cannot be undone from this app.'))return;
    try{await request('/api/account/delete',{confirm:'DELETE'});location.replace('/');}
    catch(error){$('message').textContent=error.message;}
  };
  $('freeStart').onclick=async()=>{
    try { await request('/api/capture/free',{request_id:crypto.randomUUID(),target:Number($('freeTarget').value)}); await refresh(); }
    catch(error){ $('freeStatus').textContent=error.message; }
  };
  $('freeEnd').onclick=async()=>{
    if (!activeChallenge || !confirm('End this free set? Resolve pending camera reports first. Already accepted reps remain counted.')) return;
    try { await request('/api/capture/end',{run_id:activeChallenge.id}); await refresh(); }
    catch(error){ $('freeStatus').textContent=error.message; }
  };
  $('loadRewards').onclick = loadRewards;
  for (const binding of ['pointsBinding', 'friesBinding']) {
    $(binding).addEventListener('toggle', () => {
      if ($(binding).open) void loadRewards();
    });
  }
  $('triggerMode').onchange = updateRulesDisplay;
  $('friesEnabled').onchange = () => {
    updateRulesDisplay();
    if ($('friesEnabled').checked) {
      $('friesRuleFields').open = true;
      if (!$('friesRewardId').value) $('friesBinding').open = true;
    }
  };
  for (const [picker, input] of rewardBindings) {
    $(picker).onchange = () => {
      $(input).value = $(picker).value;
      updateRewardBindings();
    };
    $(input).oninput = updateRewardBindings;
  }
  $('friesReps').oninput = updateRulesDisplay;
  for (const id of ['bitsUnit', 'bitsBundleUnit', 'rewardDailyLimit']) $(id).oninput = updateRulesDisplay;
  $('rules').addEventListener('invalid', event => {
    for (let details = event.target.closest('details'); details; details = details.parentElement.closest('details')) {
      details.open = true;
    }
  }, true);
  $('challengeStart').onclick = async () => {
    $('challengeStart').disabled = true;
    try { await request('/api/challenge/start', {request_id:crypto.randomUUID()}); await refresh(); }
    catch (error) { $('challengeStatus').textContent = error.message; }
  };
  $('challengePause').onclick = async () => {
    if (!activeChallenge) return;
    $('challengePause').disabled = true;
    try { await request('/api/challenge/pause', {run_id:activeChallenge.id}); await refresh(); }
    catch (error) { $('challengeStatus').textContent = error.message; }
  };
  $('rules').onsubmit = async event => {
    event.preventDefault();
    const values = Object.fromEntries(Object.entries(ruleFields).map(([key,id]) => {
      const input = $(id);
      return [key, input.disabled ? savedRules[key] : key.endsWith('reward_id') ? input.value.trim() : Number(input.value)];
    }));
    const friesEnabled = $('friesEnabled').checked;
    if (friesEnabled && !values.fries_reward_id) {
      $('friesBinding').open = true;
      $('rulesMessage').textContent = $('rules').dataset.missingFries;
      return;
    }
    if (!friesEnabled) values.fries_reward_id = '';
    values.trigger_mode = $('triggerMode').value;
    $('saveRules').disabled = true;
    try {
      const result = await request('/api/rules', values);
      savedRules = result.rules;
      $('legacyRulesNotice').hidden = true;
      $('rulesMessage').textContent = $('rules').dataset.saved;
    } catch (error) { $('rulesMessage').textContent = error.message; }
    finally { $('saveRules').disabled = false; }
  };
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
  $('rotate').onclick = async () => {
    if (hasOverlayLink && !confirm($('rotate').dataset.confirm)) return;
    try { const data = await request('/api/overlay/rotate', {}); showOverlayLink(data); $('overlayUrl').select(); }
    catch (error) { $('message').textContent = error.message; }
  };
  $('logout').onclick = async () => {
    try { await request('/api/logout', {}); location.replace('/'); }
    catch (error) { $('message').textContent = error.message; }
  };
}
await refresh();
setInterval(refresh, overlay ? 3000 : 10000);
