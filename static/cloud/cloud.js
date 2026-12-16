import {renderDonations} from './donations.js';
import {showDonations} from './resourceProvider/rewardRules.js';
import {editableRules} from './rewardMath.mjs';
import {createRateEditor} from './rewardRules.js';
let csrf = '';
let savedRules = null;
let savedTips = null;
let rewards = null;
let loadingRewards = false;
let rulesEdited = false;
let presetRewards = null;
let rewardAccess = null;
let listenerEnabled = false;
let accountId = null;
let registrationRevision = 0;
const ruleFields = {
  sub_unit:'subUnit', gift_unit:'giftUnit', reward_unit:'rewardUnit', fries_unit:'friesUnit',
  reward_id:'rewardId', reward_reps:'rewardReps', sub_reps:'subReps', gift_reps:'giftReps', bits_unit:'bitsUnit', bits_reps:'bitsReps', bits_bundle_unit:'bitsBundleUnit', bits_bundle_reps:'bitsBundleReps', fries_reward_id:'friesRewardId', fries_reps:'friesReps', reward_daily_limit:'rewardDailyLimit'};
const $ = id => document.getElementById(id);
const overlay = document.body.classList.contains('overlay');
const accountPanels = Array.from(document.querySelectorAll('[data-account-panel]'))
  .filter(panel => showDonations || panel.dataset.accountPanel !== 'donations');
const accountLinks = document.querySelectorAll('[data-account-nav]');
const modeButtons = document.querySelectorAll('[data-rule-mode]');
const ruleSwitches = document.querySelectorAll('[data-rule-switch]');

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
  if (activeSection === 'reward-rules' && savedRules) void loadRewards();
  if (anchor === 'friesTitle') $('friesTitle').scrollIntoView();
  if (eventDetail) {
    $(anchor).focus({preventScroll:true});
    $(anchor).scrollIntoView({block:'center'});
  }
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
  {picker:'rewardPicker', input:'rewardId', name:'pointsRewardName', toggle:'rewardEnabled'},
  {picker:'friesPicker', input:'friesRewardId', name:'friesRewardName', toggle:'friesEnabled'},
];

function openBinding(binding) {
  $('linkedRewards').open = true;
  const picker = $(binding.picker);
  if (picker.disabled) {
    const manual = $(binding.input);
    manual.closest('details').open = true;
    manual.focus();
  } else picker.focus();
}

function updateRuleAction() {
  const usePreset = !rulesEdited && presetRewards !== null &&
    $('triggerMode').value === 'both' && !savedRules?.reward_id && !savedRules?.fries_reward_id;
  $('chooseExtraRewards').hidden = !usePreset;
  $('saveRules').hidden = usePreset;
  $('discardRules').hidden = !rulesEdited;
  $('saveRules').disabled = $('discardRules').disabled || (!rulesEdited && savedRules?.trigger_mode !== 'legacy');
}

function markRulesEdited() {
  rulesEdited = true;
  updateRuleAction();
  $('rulesMessage').textContent = $('rules').dataset.note;
}

function updateRewardBindings() {
  for (const {picker, input, name} of rewardBindings) {
    const id = $(input).value.trim();
    const reward = rewards?.find(item => item.id === id);
    $(picker).value = reward ? id : '';
    $(name).textContent = reward?.title || $(name).dataset.fallback;
  }
}

const rateEditor = overlay ? null : createRateEditor(readBase);

function readBase() {
  const values = {};
  for (const [key,id] of Object.entries(ruleFields)) {
    const input = $(id);
    if (key.endsWith('reward_id')) values[key] = input.value.trim();
    else values[key] = input.value && input.validity.valid ? input.valueAsNumber : savedRules[key];
  }
  for (const toggle of ruleSwitches) values[toggle.dataset.ruleSwitch] = toggle.checked;
  return values;
}

function loadRuleFields(raw, donations) {
  const rules = editableRules(raw);
  savedRules = rules;
  savedTips = donations;
  rulesEdited = false;
  $('linkedRewards').open = false;
  $('legacyBundle').hidden = !rules.bits_bundle_reps;
  rateEditor.load(rules, donations);
  for (const [key,id] of Object.entries(ruleFields)) $(id).value = rules[key];
  for (const toggle of ruleSwitches) {
    const key = toggle.dataset.ruleSwitch;
    const name = key.replace(/_enabled$/, '');
    const bound = name === 'reward' ? rules.reward_id : name === 'fries' ? rules.fries_reward_id : true;
    // Older accounts could disable all Cheers by setting the base amount to zero.
    const legacyOff = name === 'bits_bundle' && rules.bits_enabled !== false && !rules.bits_reps;
    toggle.checked = rules[key] !== false && !!bound && rules[name + '_reps'] > 0 && !legacyOff;
  }
  $('triggerMode').value = rules.trigger_mode === 'legacy' ? 'both' : rules.trigger_mode;
  $('legacyRulesNotice').hidden = rules.trigger_mode !== 'legacy' || !rules.reward_id;
  updateRulesDisplay();
}

function updateRulesDisplay() {
  const mode = $('triggerMode').value;
  for (const button of modeButtons) button.setAttribute('aria-pressed', String(button.dataset.ruleMode === mode));
  const groups = [
    ['paidRuleFields', mode !== 'points'],
    ['pointsRuleFields', mode !== 'paid'],
    ['bonusGroup', mode !== 'points'],
  ];
  for (const [id, visible] of groups) {
    const group = $(id);
    group.hidden = !visible;
    for (const input of group.querySelectorAll('input')) input.disabled = !visible;
  }
  for (const toggle of ruleSwitches) {
    const row = toggle.closest('.account-trigger');
    if (!row) continue;
    for (const input of row.querySelectorAll('input[type=number]')) {
      input.disabled = toggle.disabled || !toggle.checked;
    }
  }
  const summary = $('rewardLimitSummary');
  const limit = $('rewardDailyLimit').value;
  summary.textContent = limit && Number(limit) > 0 ? `· ${limit} ${summary.dataset.perViewer}` : `· ${summary.dataset.unlimited}`;
  const bothTiers = !$('bitsUnit').disabled && !$('bitsBundleUnit').disabled;
  const base = $('bitsUnit').valueAsNumber;
  const bundle = $('bitsBundleUnit').valueAsNumber;
  const invalid = bothTiers && base > 0 && bundle > 0 && (bundle <= base || bundle % base !== 0);
  $('bitsHelp').hidden = !bothTiers;
  $('bitsBundleUnit').setCustomValidity(invalid ? $('bitsHelp').dataset.invalid : '');
  $('pointsBinding').hidden = mode === 'paid';
  $('rewardId').disabled = mode === 'paid';
  rateEditor.update();
  updateRewardBindings();
  updateRuleAction();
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
  presetRewards = null;
  updateRuleAction();
  for (const {picker} of rewardBindings) {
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
    for (const {picker} of rewardBindings) {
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
      presetRewards = {squats:squats[0].id, fries:fries[0].id};
      updateRuleAction();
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
      $('login').hidden = true; $('account').hidden = false;
      if (firstLoad) showAccountSection();
      totals(data.user);
      streamTotals(data.stream);
      if (showDonations) renderDonations(data, request);
      if (!savedRules) {
        loadRuleFields(data.rules, data.donations);
      }
      updateRewardAccess(data);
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
      if ($('triggerMode').value === button.dataset.ruleMode) return;
      $('triggerMode').value = button.dataset.ruleMode;
      markRulesEdited();
      updateRulesDisplay();
    };
  }
  const params = new URLSearchParams(location.search);
  const from = params.get('from');
  const back = $('backToLive');
  if (from === 'viewer-rewards') {
    back.href = '/dashboard#live-settings';
  } else if (from === 'camera' || from === 'integrations' || from === 'history') {
    back.href = {camera:'/camera',integrations:'/dashboard/streamlabs',history:'/dashboard/history'}[from];
    const returnTo = params.get('returnTo');
    if (from === 'history' && /^\/dashboard\/history(?:\/(?:wrapped|leaderboard))?(?:\?.*)?$/.test(returnTo)) {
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
  $('loadRewards').onclick = loadRewards;
  $('linkedRewards').ontoggle = () => {
    if ($('linkedRewards').open) void loadRewards();
  };
  $('discardRules').onclick = () => {
    loadRuleFields(savedRules, savedTips);
    $('rulesMessage').textContent = $('rules').dataset.note;
  };
  $('chooseExtraRewards').onclick = () => {
    if (!presetRewards || $('chooseExtraRewards').hidden) return;
    $('rewardId').value = presetRewards.squats;
    $('friesRewardId').value = presetRewards.fries;
    $('rewardReps').value = $('friesReps').value = 1;
    $('rewardUnit').value = $('friesUnit').value = 1;
    $('rewardDailyLimit').value = 5;
    markRulesEdited();
    $('rewardEnabled').checked = $('friesEnabled').checked = true;
    $('linkedRewards').open = false;
    updateRulesDisplay();
    $('rulesMessage').textContent = $('rules').dataset.pending;
    $('saveRules').focus();
  };
  for (const binding of rewardBindings) {
    const {picker, input, name, toggle} = binding;
    const button = $(name).closest('button');
    button.onclick = () => openBinding(binding);
    $(toggle).onchange = () => {
      if ($(toggle).checked && !$(input).value) openBinding(binding);
    };
    $(picker).onchange = () => {
      $(input).value = $(picker).value;
      updateRewardBindings();
    };
    $(input).oninput = updateRewardBindings;
  }
  $('rules').addEventListener('input', event => {
    if (!savedRules) return;
    markRulesEdited();
    // Reward pickers commit their selected ID on change, after the input event.
    if (event.target.matches('input[type=number], [role=switch]')) updateRulesDisplay();
  });
  $('rules').addEventListener('bonusesChanged', markRulesEdited);
  if (showDonations) {
    document.querySelector('[data-account-nav="donations"]').hidden = false;
    $('donations').addEventListener('ratesChanged', event => {
      savedTips = event.detail;
      if (savedRules) rateEditor.refreshTips(savedTips);
    });
  }
  $('rules').addEventListener('invalid', event => {
    for (let details = event.target.closest('details'); details; details = details.parentElement.closest('details')) {
      details.open = true;
    }
  }, true);
  $('rules').onsubmit = async event => {
    event.preventDefault();
    const values = {...readBase(), ...rateEditor.values()};
    if ($('triggerMode').value === 'points') {
      values.bonuses = savedRules.bonuses;
      values.tip_rates = {};
    }
    for (const toggle of ruleSwitches) {
      const key = toggle.dataset.ruleSwitch;
      if (toggle.disabled) {
        const name = key.replace(/_enabled$/, '');
        for (const suffix of ['_enabled', '_unit', '_reps']) values[name + suffix] = savedRules[name + suffix];
        if (name === 'reward') values.reward_id = savedRules.reward_id;
      }
    }
    for (const binding of rewardBindings) {
      const toggle = $(binding.toggle);
      if (!toggle.disabled && toggle.checked && !$(binding.input).value.trim()) {
        openBinding(binding);
        const labels = $('rules').dataset;
        $('rulesMessage').textContent = binding.toggle === 'rewardEnabled' ? labels.missingPoints : labels.missingFries;
        return;
      }
    }
    values.trigger_mode = $('triggerMode').value;
    $('saveRules').disabled = $('discardRules').disabled = true;
    try {
      const result = await request('/api/rules', values);
      loadRuleFields(result.rules, result.donations);
      void refresh();
      $('rulesMessage').textContent = $('rules').dataset.saved;
    } catch (error) { $('rulesMessage').textContent = error.message; }
    finally { $('discardRules').disabled = false; updateRuleAction(); }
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
  $('logout').onclick = async () => {
    try { await request('/api/logout', {}); location.replace('/'); }
    catch (error) { $('message').textContent = error.message; }
  };
}
await refresh();
setInterval(refresh, overlay ? 3000 : 10000);
