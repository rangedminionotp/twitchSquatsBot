import {accessFor, buildDraft, invalidBundle, missingBinding, presetFor, rewardError, savePayload} from './rewardDraft.mjs';
import {createRateEditor} from './rewardRules.js';
import {isTransientFailure, readSettings} from './api.js';
import copy, {showDonations} from './resourceProvider/rewardRules.js';

// Compatibility adapter for Python installations without a frontend build.
export function mountLegacyRewards(request, refresh) {
  const fields = document.getElementById('legacyRewardFields');
  fields.replaceWith(fields.content);
  let latest;
  let base;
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
    {kind:'reward', picker:'rewardPicker', input:'rewardId', name:'pointsRewardName', toggle:'rewardEnabled'},
    {kind:'fries', picker:'friesPicker', input:'friesRewardId', name:'friesRewardName', toggle:'friesEnabled'},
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
      $('triggerMode').value === 'both' && !base?.rules.reward_id && !base?.rules.fries_reward_id;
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
    for (const {kind, picker, input, name} of rewardBindings) {
      const id = $(input).value.trim();
      const reward = rewards?.find(item => item.id === id);
      $(picker).value = reward ? id : '';
      $(name).textContent = reward?.title || $(name).dataset.fallback;
      $('previewKind').querySelector(`option[value="${kind}"]`).textContent = $(name).textContent;
    }
  }

  const rateEditor = createRateEditor(readBase);

  function readBase() {
    const values = {};
    for (const [key,id] of Object.entries(ruleFields)) {
      const input = $(id);
      if (key.endsWith('reward_id')) values[key] = input.value.trim();
      else values[key] = input.value && input.validity.valid ? input.valueAsNumber : base.rules[key];
    }
    for (const toggle of ruleSwitches) values[toggle.dataset.ruleSwitch] = toggle.checked;
    return values;
  }

  function loadRuleFields(snapshot) {
    // The unbuilt form offers every known provider, even before connection.
    base = buildDraft(snapshot, showDonations, Object.keys(copy.providers));
    const {rules, raw} = base;
    savedDraft = null;
    showBindings(false);
    $('legacyBundle').hidden = !rules.bits_bundle_reps;
    rateEditor.load(base, snapshot);
    for (const [key,id] of Object.entries(ruleFields)) $(id).value = rules[key];
    for (const toggle of ruleSwitches) toggle.checked = rules[toggle.dataset.ruleSwitch];
    $('triggerMode').value = rules.trigger_mode;
    $('legacyRulesNotice').hidden = raw.trigger_mode !== 'legacy' || !raw.reward_id;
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
    const invalid = bothTiers && invalidBundle({
      trigger_mode:mode, bits_enabled:true, bits_bundle_enabled:true,
      bits_bundle_reps:$('bitsBundleReps').valueAsNumber,
      bits_unit:$('bitsUnit').valueAsNumber, bits_bundle_unit:$('bitsBundleUnit').valueAsNumber,
    });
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
    const access = accessFor(data);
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
    if (rewardAccess !== 'granted' || loadingRewards || rewards?.length || !base) return;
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
      presetRewards = presetFor(rewards);
      updateRuleAction();
      showRewardStatus('');
    } catch (error) {
      if (rewardAccess === 'granted') {
        showRewardStatus(rewardError(error));
      }
    } finally {
      loadingRewards = false;
    }
  }

  $('loadRewards').onclick = loadRewards;
  $('manageLinks').onclick = () => showBindings($('linkedRewards').hidden);
  $('discardRules').onclick = () => {
    loadRuleFields(latest);
    $('rulesMessage').textContent = '';
  };
  $('chooseExtraRewards').onclick = () => {
    if (!presetRewards || $('chooseExtraRewards').hidden) return;
    for (const [key, value] of Object.entries(presetRewards)) {
      if (ruleFields[key]) $(ruleFields[key]).value = value;
      else document.querySelector('[data-rule-switch="' + key + '"]').checked = value;
    }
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
    if (!base) return;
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
    const {bonuses, tips} = rateEditor.values();
    const rules = {...readBase(), trigger_mode:$('triggerMode').value, bonuses};
    const values = savePayload(base, {rules, tips});
    const kind = missingBinding(values);
    if (kind) {
      openBinding(rewardBindings.find(binding => binding.kind === kind));
      const labels = $('rules').dataset;
      $('rulesMessage').textContent = kind === 'reward' ? labels.missingPoints : labels.missingFries;
      return;
    }
    $('saveRules').disabled = $('discardRules').disabled = $('migrateRules').disabled = true;
    $('rules').inert = true;
    try {
      const result = await request('/api/rules', values);
      latest = result;
      loadRuleFields(result);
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
      if (!base || (base.rules_revision !== data.rules_revision && $('discardRules').hidden && !$('rules').inert)) {
        loadRuleFields(data);
      } else {
        rateEditor.updateConnections(data);
      }
      updateRewardAccess(data);
      $('listenerSetup').hidden = !data.events_available || data.event_listener.enabled;
    },
  };
}
