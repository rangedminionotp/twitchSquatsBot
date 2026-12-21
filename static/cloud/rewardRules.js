import {donations, tipConnection} from './resourceProvider/donations.js';
import copy from './resourceProvider/rewardRules.js';
import {bonusPreview, rulePreview} from './rewardMath.mjs';
import {mascot, playSprite} from './mascot.js';

const $ = id => document.getElementById(id);

function inlineRule(threshold, amount, kind, currency) {
  const trigger = document.createElement('label');
  trigger.className = 'rule-unit';
  const unit = document.createElement('span');
  threshold.before(trigger);
  trigger.append(threshold, unit);
  return () => {
    amount.style.setProperty('--digits', Math.max(1, amount.value.length) + 'ch');
    unit.textContent = currency || copy.unit(kind, threshold.value);
  };
}

function rateRow(label, unit, reps, enabled) {
  const row = document.createElement('div');
  row.className = 'account-trigger';
  const threshold = document.createElement('input');
  threshold.type = 'number';
  threshold.min = 1;
  threshold.max = 100000;
  threshold.required = true;
  const amount = threshold.cloneNode();
  threshold.value = unit;
  amount.value = reps;
  const sign = document.createElement('label');
  sign.className = 'rule-amount';
  sign.append('+', amount);
  const toggle = document.createElement('input');
  toggle.type = 'checkbox';
  toggle.setAttribute('role', 'switch');
  toggle.checked = enabled;
  row.append(label, threshold, sign, toggle);
  return {row, threshold, amount, toggle};
}

function setUnit(input, tip) {
  input.min = tip ? '0.01' : '1';
  input.step = tip ? 'any' : '1';
  input.max = tip ? '1000000' : '100000';
}

function numeric(input, fallback) {
  return input.validity.valid && input.value ? input.valueAsNumber : fallback;
}

function createRulePreview() {
  const select = $('previewKind');
  const quantity = $('previewQuantity');
  const total = $('previewTotal');
  const detail = $('previewDetail');
  const samples = new Map([['gift', 5], ['bits', 1000]]);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let draft;
  let clip;
  let animation;
  let selected;

  function animateCat() {
    animation?.cancel();
    animation = playSprite($('previewCat'), clip, {loop:true, reduced:motion.matches});
  }
  motion.addEventListener('change', () => { if (clip) animateCat(); });

  function render() {
    if (!draft) return;
    const {rules, rates, invalid} = draft;
    const kind = select.value;
    $('previewUnit').textContent = rates[kind] ? ` (${rates[kind].currency})` : '';
    if (selected !== kind) {
      selected = kind;
      quantity.min = rates[kind] ? '0.01' : '1';
      quantity.step = rates[kind] ? 'any' : '1';
      quantity.value = samples.get(kind) ?? 1;
      clip = kind === 'fries' ? mascot.fries : mascot.standby;
      animateCat();
    }
    if (!quantity.validity.valid || invalid.has(kind)) {
      total.textContent = '—';
      detail.textContent = invalid.has(kind) ? copy.previewInvalid : copy.invalidQuantity;
      return;
    }
    const result = rulePreview(kind, quantity.valueAsNumber, rules, rates);
    total.dataset.negative = String(result.total < 0);
    total.textContent = copy.previewResult(result.total);
    detail.textContent = result.off ? copy.previewOff : result.limited ? copy.previewLimit
      : result.bonus ? copy.previewBreakdown(result.base, result.bonus) : '';
  }
  select.onchange = render;
  quantity.oninput = () => {
    if (quantity.validity.valid) samples.set(select.value, quantity.value);
    render();
  };

  return (rules, rates, tips, invalid) => {
    draft = {rules, rates, invalid};
    for (const source of tips.keys()) {
      if (!select.querySelector(`option[value="${source}"]`)) select.add(new Option(copy.previewTip(source), source));
    }
    const mode = $('triggerMode').value;
    for (const option of select.options) {
      const kind = option.value;
      option.hidden = kind === 'reward' ? mode === 'paid'
        : kind !== 'fries' && (mode === 'points' || !!tips.get(kind)?.row.hidden);
      option.disabled = option.hidden;
    }
    if (!select.selectedOptions[0] || select.selectedOptions[0].hidden) {
      select.value = mode === 'points' ? 'reward' : 'gift';
    }
    render();
  };
}

export function createRateEditor(readBase) {
  const tips = new Map();
  const bonuses = new Map();
  let draft;
  const updatePreview = createRulePreview();
  const add = $('addBonus');
  const panel = $('bonusGroup');
  let bonusId = 0;
  const baseRows = Array.from(document.querySelectorAll('[data-rule-switch]'), toggle => {
    const [threshold, amount] = toggle.closest('.account-trigger').querySelectorAll('input[type=number]');
    return inlineRule(threshold, amount, toggle.dataset.ruleSwitch.replace(/_enabled$/, ''));
  });

  function setTips(settings) {
    tips.clear();
    $('tipRules').replaceChildren();
    for (const [source, config] of Object.entries(settings)) {
      const title = copy.tipLabel(source, config.currency);
      const label = document.createElement('label');
      label.htmlFor = source + 'Rate';
      label.append($('tipRuleIcon').content.cloneNode(true), copy.tipName(source));
      const {row, threshold, amount, toggle} = rateRow(label, config.unit, config.squats, config.rate_enabled);
      toggle.id = label.htmlFor;
      setUnit(threshold, true);
      const refresh = inlineRule(threshold, amount, source, config.currency);
      threshold.setAttribute('aria-label', copy.tipAmount(title));
      amount.setAttribute('aria-label', copy.tipSquats(title));
      const link = document.createElement('a');
      link.href = '/dashboard/settings/donations';
      link.id = toggle.id + 'Status';
      link.className = 'tip-connect';
      link.title = toggle.title = copy.tipHelp;
      toggle.setAttribute('aria-label', copy.tipRate(copy.tipName(source)));
      toggle.setAttribute('aria-describedby', link.id);
      const name = document.createElement('div');
      name.className = 'tip-name';
      label.before(name);
      name.append(label, link);
      $('tipRules').append(row);
      tips.set(source, {config, link, row, title, threshold, amount, toggle, refresh});
    }
  }

  function appendBonus(initial, open = false) {
    const item = document.createElement('div');
    item.className = 'bonus-item';
    const line = $('bonusLine').content.firstElementChild.cloneNode(true);
    const summary = line.querySelector('.bonus-event');
    const extra = line.querySelector('strong');
    const edit = line.querySelector('button');
    const event = document.createElement('select');
    event.setAttribute('aria-label', copy.eventLabel);
    for (const [kind, title] of Object.entries(copy.options)) event.add(new Option(title, kind));
    for (const [kind, tip] of tips) event.add(new Option(tip.title, kind));
    event.value = initial.kind;
    const {row, threshold, amount, toggle} = rateRow(event, initial.unit, initial.reps, initial.enabled);
    row.id = 'bonusEditor' + ++bonusId;
    edit.setAttribute('aria-controls', row.id);
    function setOpen(value) {
      row.hidden = !value;
      edit.setAttribute('aria-expanded', String(value));
    }
    setOpen(open);
    edit.onclick = () => {
      setOpen(row.hidden);
      if (!row.hidden && !event.disabled) event.focus();
    };
    row.addEventListener('invalid', () => setOpen(true), true);
    threshold.setAttribute('aria-label', copy.thresholdLabel);
    amount.setAttribute('aria-label', copy.extraLabel);
    toggle.setAttribute('aria-label', copy.toggleLabel);
    const preview = document.createElement('output');
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'account-text-button';
    remove.textContent = copy.removeLabel;
    remove.title = copy.removeLabel;
    remove.setAttribute('aria-label', copy.removeLabel);
    remove.onclick = () => {
      bonuses.delete(row);
      item.remove();
      panel.dispatchEvent(new Event('bonusesChanged', {bubbles:true}));
      update();
      add.focus();
    };
    event.onchange = () => {
      if (!tips.has(event.value) && !threshold.validity.valid) threshold.value = 1;
      update();
      panel.dispatchEvent(new Event('bonusesChanged', {bubbles:true}));
    };
    row.className = 'bonus-editor';
    const every = document.createElement('label');
    every.append(copy.every, ' ', threshold);
    row.insertBefore(every, amount.parentElement);
    amount.parentElement.append(' ', copy.bonus);
    row.append(preview, remove);
    line.append(toggle);
    item.append(line, row);
    bonuses.set(row, {event, threshold, amount, toggle, preview, initial, summary, extra, edit});
    $('bonusRules').append(item);
    return event;
  }

  function readBonuses() {
    return Array.from(bonuses.values(), ({event, threshold, amount, toggle, initial}) => {
      const kind = event.value;
      const tip = tips.has(kind);
      const fallback = kind === initial.kind ? initial.unit : 1;
      const unit = tip ? threshold.value || String(fallback) : numeric(threshold, Number(fallback));
      return {kind, enabled:toggle.checked, unit,
        reps:numeric(amount, initial.reps)};
    });
  }

  function readTips() {
    const result = {};
    for (const [source, {config, threshold, amount, toggle}] of tips) {
      const rate = {unit:threshold.value || config.unit, squats:numeric(amount, config.squats),
        currency:config.currency, rate_enabled:toggle.checked};
      result[source] = {...config, ...rate};
    }
    return result;
  }

  function update() {
    const paused = $('bonusGroup').hidden;
    $('noBonuses').hidden = bonuses.size > 0;
    baseRows.forEach(refresh => refresh());
    add.disabled = paused || bonuses.size >= draft.capacity;
    for (const {event, threshold, amount, toggle} of bonuses.values()) {
      setUnit(threshold, tips.has(event.value));
      event.disabled = threshold.disabled = amount.disabled = paused || !toggle.checked;
    }
    const rules = {...readBase(), bonuses:readBonuses()};
    const rates = readTips();
    const invalid = new Set();
    for (const toggle of document.querySelectorAll('[data-rule-switch]')) {
      if (toggle.closest('.account-trigger').querySelector('input:invalid')) {
        invalid.add(toggle.dataset.ruleSwitch.replace(/(_bundle)?_enabled$/, ''));
      }
    }
    if (!$('rewardDailyLimit').validity.valid) {
      invalid.add('reward');
      invalid.add('fries');
    }
    for (const [kind, {row, threshold, amount, toggle, config, refresh}] of tips) {
      refresh();
      row.hidden = !config.token_configured && !rules.bonuses.some(rule => rule.kind === kind);
      threshold.disabled = amount.disabled = paused || row.hidden || !toggle.checked;
      if (row.querySelector('input:invalid')) invalid.add(kind);
    }
    for (const [index, {preview, threshold, amount, toggle, summary, extra, edit}] of [...bonuses.values()].entries()) {
      const {kind, unit, reps} = rules.bonuses[index];
      summary.textContent = copy.bonusEvent(kind, unit, rates[kind]?.currency);
      extra.textContent = '+' + copy.number(reps) + ' ' + copy.bonus;
      const description = ' · ' + summary.textContent + ' · ' + extra.textContent;
      edit.setAttribute('aria-label', copy.editLabel + description);
      toggle.setAttribute('aria-label', copy.toggleLabel + description);
      preview.hidden = !toggle.checked || !threshold.validity.valid || !amount.validity.valid;
      if (toggle.checked && preview.hidden) invalid.add(kind);
      if (!preview.hidden) {
        const sample = tips.has(kind) && !tips.get(kind).config.enabled;
        preview.textContent = (sample ? copy.unlinked : '') + copy.preview(kind, unit, rates[kind]?.currency,
          bonusPreview(kind, unit, rules, rates));
      }
    }
    updatePreview(rules, rates, tips, invalid);
  }

  add.onclick = () => {
    const event = appendBonus({kind:'gift', unit:5, reps:3, enabled:true}, true);
    update();
    panel.dispatchEvent(new Event('bonusesChanged', {bubbles:true}));
    event.focus();
  };
  function updateConnections(snapshot) {
    for (const [source, {link}] of tips) {
      const state = tipConnection(snapshot.donations?.[source], snapshot.donation_status?.[source]);
      if (link.dataset.state === state) continue;
      link.dataset.state = state;
      link.textContent = donations[state];
    }
  }

  return {
    updateConnections,
    load(base, snapshot) {
      setTips(base.tips);
      updateConnections(snapshot);
      const expanded = Array.from(bonuses.keys(), row => !row.hidden);
      bonuses.clear();
      $('bonusRules').replaceChildren();
      draft = base.bonuses;
      draft.visible.forEach((bonus, i) => appendBonus(bonus, expanded[i]));
    },
    update,
    values: () => ({bonuses:readBonuses(), tips:readTips()}),
  };
}
