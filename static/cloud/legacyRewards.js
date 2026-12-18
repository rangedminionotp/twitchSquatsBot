import {editableRules} from './rewardMath.mjs';
import {createRateEditor} from './rewardRules.js';
import {isTransientFailure, readSettings} from './api.js';
import copy from './resourceProvider/rewardRules.js';

// Compatibility adapter for Python installations without a frontend build.
export function mountLegacyRewards(request, refresh) {
  const fields = document.getElementById('legacyRewardFields');
  fields.replaceWith(fields.content);
  let latest;
  let savedRevision;
  let savedRules = null;
  let rewards = null;
  let loadingRewards = false;
  let savedDraft = null;
  let presetRewards = null;
  let rewardAccess = null;
  const ruleFields = {
    sub_unit:'subUnit', gift_unit:'giftUnit', reward_unit:'rewardUnit', fries_unit:'friesUnit',
    reward_id:'rewardId', reward_reps:'rewardReps', sub_reps:'subReps', gift_reps:'giftReps', bits_unit:'bitsUnit', bits_reps:'bitsReps', bits_bundle_unit:'bitsBundleUnit', bits_bundle_reps:'bitsBundleReps', fries_reward_id:'friesRewardId', fries_reps:'friesReps', reward_daily_limit:'rewardDailyLimit'};
  const $ = id => document.getElementById(id);
  const ruleSwitches = document.querySelectorAll('[data-rule-switch]');

  const rewardBindings = [
    {picker:'rewardPicker', input:'rewardId', name:'pointsRewardName', toggle:'rewardEnabled'},
    {picker:'friesPicker', input:'friesRewardId', name:'friesRewardName', toggle:'friesEnabled'},
  ];

  function showBindings(open) {
    $('linkedRewards').hidden = !open;
    $('manageLinks').setAttribute('aria-expanded', String(open));
    if (open) void loadRewards();
  }

  function openBinding(binding) {
    showBindings(true);
    const picker = $(binding.picker);
    if (picker.disabled) {
      const manual = $(binding.input);
      manual.closest('details').open = true;
      manual.focus();
    } else picker.focus();
  }

  function ruleSnapshot() {
    return JSON.stringify({mode:$('triggerMode').value, ...readBase(), ...rateEditor.values()});
  }

  function updateRuleAction() {
    const rulesEdited = savedDraft !== null && ($('rules').matches(':invalid') || savedDraft !== ruleSnapshot());
    const usePreset = !rulesEdited && presetRewards !== null &&
      $('triggerMode').value === 'both' && !savedRules?.reward_id && !savedRules?.fries_reward_id;
    $('chooseExtraRewards').hidden = !usePreset;
    $('discardRules').hidden = !rulesEdited;
    $('saveRules').disabled = $('discardRules').disabled || !rulesEdited;
    $('migrateRules').hidden = rulesEdited || $('legacyRulesNotice').hidden;
  }

  function markRulesEdited() {
    updateRuleAction();
    $('rulesMessage').textContent = '';
  }

  function updateRewardBindings() {
    for (const {picker, input, name} of rewardBindings) {
      const id = $(input).value.trim();
      const reward = rewards?.find(item => item.id === id);
      $(picker).value = reward ? id : '';
      $(name).textContent = reward?.title || $(name).dataset.fallback;
      const kind = name === 'pointsRewardName' ? 'reward' : 'fries';
      $('previewKind').querySelector(`option[value="${kind}"]`).textContent = $(name).textContent;
    }
  }

  const rateEditor = createRateEditor(readBase);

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

  function loadRuleFields(raw, donations, revision) {
    savedRevision = revision;
    const rules = editableRules(raw);
    savedRules = rules;
    savedDraft = null;
    showBindings(false);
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
    savedDraft = ruleSnapshot();
    updateRuleAction();
  }

  function updateRulesDisplay() {
    const mode = $('triggerMode').value;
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
      const data = await readSettings('/api/rewards');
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

  $('loadRewards').onclick = loadRewards;
  $('manageLinks').onclick = () => showBindings($('linkedRewards').hidden);
  $('discardRules').onclick = () => {
    loadRuleFields(latest.rules, latest.donations, latest.rules_revision);
    $('rulesMessage').textContent = '';
  };
  $('chooseExtraRewards').onclick = () => {
    if (!presetRewards || $('chooseExtraRewards').hidden) return;
    $('rewardId').value = presetRewards.squats;
    $('friesRewardId').value = presetRewards.fries;
    $('rewardReps').value = $('friesReps').value = 1;
    $('rewardUnit').value = $('friesUnit').value = 1;
    $('rewardDailyLimit').value = 5;
    $('rewardEnabled').checked = $('friesEnabled').checked = true;
    showBindings(false);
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
      markRulesEdited();
    };
    $(input).oninput = updateRewardBindings;
  }
  $('rules').addEventListener('input', event => {
    if (!savedRules) return;
    if (event.target === $('rewardPicker') || event.target === $('friesPicker')) return;
    $('rulesMessage').textContent = '';
    updateRulesDisplay();
  });
  $('rules').addEventListener('bonusesChanged', markRulesEdited);
  $('rules').addEventListener('invalid', event => {
    for (let details = event.target.closest('details'); details; details = details.parentElement.closest('details')) {
      details.open = true;
    }
  }, true);
  $('rules').onsubmit = async event => {
    event.preventDefault();
    if ($('discardRules').disabled || ($('saveRules').disabled && event.submitter !== $('migrateRules'))) return;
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
    values.rules_revision = savedRevision;
    values.trigger_mode = $('triggerMode').value;
    $('saveRules').disabled = $('discardRules').disabled = $('migrateRules').disabled = true;
    $('rules').inert = true;
    try {
      const result = await request('/api/rules', values);
      latest = result;
      loadRuleFields(result.rules, result.donations, result.rules_revision);
      void refresh();
      $('rulesMessage').textContent = $('rules').dataset.saved;
    } catch (error) { $('rulesMessage').textContent = isTransientFailure(error) ? copy.saveUnconfirmed : error.message; }
    finally {
      $('rules').inert = false;
      $('discardRules').disabled = $('migrateRules').disabled = false;
      updateRuleAction();
    }
  };

  return {
    show: loadRewards,
    update(data) {
      latest = data;
      if (!savedRules || (savedRevision !== data.rules_revision && $('discardRules').hidden && !$('rules').inert)) {
        loadRuleFields(data.rules, data.donations, data.rules_revision);
      }
      updateRewardAccess(data);
      $('listenerSetup').hidden = !data.events_available || data.event_listener.enabled;
    },
  };
}
