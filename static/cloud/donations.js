import {donations as copy, tipConnection} from './resourceProvider/donations.js';

import {bonusPreview} from './rewardMath.mjs';

function node(tag, text = '', className = '') {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}

function control(text, onClick, style = '') {
  const button = node('button', text, style);
  button.type = 'button';
  button.onclick = onClick;
  return button;
}

function field(parent, name, label, value, options = {}) {
  const wrapper = node('label', label);
  const input = Object.assign(node('input'), {name, required: true, type:'text', value}, options);
  wrapper.append(input);
  parent.append(wrapper);
  return input;
}

function rateFields(form, config, inline) {
  const fields = node('div', '', 'tip-fields');
  const unit = field(fields, 'unit', inline ? copy.every : copy.amountLabel, config.unit,
    {type:'number', min:'0.01', max:'1000000', step:'any', inputMode:'decimal'});
  const currency = field(fields, 'currency', copy.currencyLabel, config.currency,
    {maxLength:3, pattern:'[a-zA-Z]{3}', spellcheck:false});
  const reps = field(fields, 'squats', inline ? copy.add : copy.countLabel, config.squats,
    {type:'number', min:'1', max:'100000', step:'1', inputMode:'numeric'});
  form.append(fields, node('p', inline ? copy.rateHelp : copy.ruleHelp, 'account-muted'));
  const limits = {};
  if (inline) {
    const details = node('details', '', 'tip-limits');
    const summary = node('summary', copy.limitTitle);
    const hint = node('span');
    summary.append(hint);
    const row = node('div', '', 'tip-fields');
    for (const [name,label] of [['per_tip_limit',copy.perTip], ['daily_limit',copy.perDay]]) {
      limits[name] = field(row, name, label, config[name], {type:'number', min:'0', max:'100000', step:'1'});
    }
    const showLimits = () => {
      hint.textContent = row.querySelector(':invalid') ? '' :
        copy.limitSummary(limits.per_tip_limit.valueAsNumber, limits.daily_limit.valueAsNumber);
    };
    showLimits();
    row.oninput = showLimits;
    details.append(summary, row, node('p', copy.limitHelp, 'account-muted'));
    form.append(details);
  }
  unit.oninput = () => unit.setCustomValidity(unit.value.length > 20 ? copy.unitLength : '');
  return () => ({
    unit:unit.value, currency:currency.value.toUpperCase(), squats:reps.valueAsNumber,
    ...Object.fromEntries(Object.entries(limits).map(([k,input]) => [k,input.valueAsNumber])),
  });
}

function providerCard(root, source, request, refresh, preview) {
  const isLabs = source === 'streamlabs';
  const card = node(isLabs ? 'div' : 'details', '', 'account-block ef-card');
  const header = node(isLabs ? 'div' : 'summary', isLabs ? '' : copy.elementsTitle, isLabs ? 'account-row' : '');
  const state = node('span', '', 'tip-state');
  if (isLabs) header.append(node('h2', copy.streamlabsTitle, 'ef-heading'));
  header.append(state);
  const rule = node('p', '', 'tip-rule');
  const actions = node('div', '', 'account-controls');
  const form = node('form');
  form.hidden = true;
  const note = node('p', '', 'tip-note');
  const result = node('p', '', 'tip-note');
  result.setAttribute('role','status');
  card.append(header, rule, form, actions, note, result);
  root.append(card);

  let config, available, status, busy = false;
  if (isLabs) {
    const url = new URL(location.href);
    const outcome = url.searchParams.get('streamlabs');
    if (outcome && Object.hasOwn(copy.callback, outcome)) {
      result.textContent = copy.callback[outcome];
      url.searchParams.delete('streamlabs');
      history.replaceState(history.state, '', url);
    }
  } else {
    card.addEventListener('toggle', () => {
      if (card.open && !config.token_configured) edit();
      if (!card.open) closeEditor();
    });
  }

  function closeEditor() {
    form.replaceChildren();
    form.hidden = true;
    actions.hidden = false;
  }

  let currentRevision, dirty = false, readRate;
  function edit() {
    const editRevision = currentRevision;
    const setup = !isLabs && !config.token_configured;
    form.replaceChildren();
    if (!isLabs) result.textContent = '';
    dirty = false;
    actions.hidden = !isLabs || !actions.childElementCount;
    form.hidden = false;
    readRate = rateFields(form, config, isLabs);
    let channel, token;
    if (setup) {
      form.append(node('p', copy.elementsHelp, 'account-muted'));
      channel = field(form, 'channel', copy.channelLabel, config.channel, {maxLength:100});
      token = field(form, 'token', copy.tokenLabel, '', {type:'password', autocomplete:'new-password', maxLength:8192});
    }
    const save = node('button', setup ? copy.setup : copy.save);
    save.type = 'submit';
    const controls = node('div', '', 'account-controls');
    controls.append(save, control(isLabs ? copy.discard : copy.cancel, () => {
      if (isLabs) {
        result.textContent = '';
        edit();
        preview();
        form.elements.unit.focus();
        return;
      }
      closeEditor();
      if (setup) card.open = false;
    }, 'tip-secondary'));
    form.append(controls);
    if (isLabs) {
      controls.append(node('span', copy.draftHelp, 'ef-caption'));
      controls.hidden = true;
      form.oninput = () => {
        const values = readRate();
        dirty = Object.entries(values).some(([key,value]) => value !== config[key]);
        result.textContent = '';
        controls.hidden = !dirty;
        actions.hidden = dirty || !actions.childElementCount;
        save.disabled = !!form.querySelector(':invalid');
        preview();
      };
    }
    form.onsubmit = event => {
      event.preventDefault();
      if (isLabs && !dirty) return;
      submit('/api/donations', {source, rules_revision:editRevision, settings:{
        ...readRate(),
        token:token?.value.trim() || '', channel:channel?.value.trim() ?? config.channel,
        clear_token:false, enabled:setup || config.enabled,
      }}, copy.saved);
    };
  }

  async function submit(path, body, message) {
    if (busy) return;
    busy = true;
    result.textContent = '';
    card.inert = true;
    try {
      const data = await request(path, body);
      if (data.url) {
        location.assign(data.url);
        return;
      }
      if (isLabs) dirty = false;
      else closeEditor();
      card.dispatchEvent(new CustomEvent('ratesChanged', {bubbles:true, detail:data.donations}));
      const next = data.donations[source];
      if (!isLabs && !next.token_configured) card.open = false;
      update(next, '', available, data.rules_revision, true);
      if (isLabs) preview();
      result.textContent = message;
      void refresh();
    } catch (error) {
      result.textContent = error.code === 'rules_conflict' ? error.message : message ? copy.failed : copy.connectFailed;
    } finally {
      busy = false;
      card.inert = false;
    }
  }

  function update(value, worker, canConnect, revision, saved = false) {
    const changed = currentRevision !== revision;
    currentRevision = revision;
    const linked = value.token_configured;
    const enabled = value.enabled && linked;
    const connection = tipConnection(value, worker);
    const live = connection === 'connected';
    const retrying = connection === 'retrying';
    const label = copy[connection];
    if (!saved && !changed && status === label && available === canConnect && JSON.stringify(value) === JSON.stringify(config)) return;
    if (!isLabs && config && linked !== config.token_configured) closeEditor();
    config = value;
    available = canConnect;
    status = label;
    state.textContent = label;
    state.dataset.live = String(live);
    rule.textContent = copy.summary(value, linked);
    rule.hidden = isLabs && value.rate_enabled !== false;
    actions.replaceChildren();
    note.textContent = isLabs && !linked ? (available ? copy.description : copy.unavailable) :
      !isLabs ? copy.duplicateNote : '';
    if (isLabs && available && (!linked || retrying)) {
      actions.append(control(linked ? copy.reconnect : copy.connect,
        () => submit('/api/donations/streamlabs/connect', {})));
    }
    if (linked) {
      actions.append(control(enabled ? copy.pause : copy.enable, () => {
        if (!enabled && !confirm(copy.confirmEnable)) return;
        const {unit, squats, currency, channel} = config;
        submit('/api/donations', {source, rules_revision:currentRevision, settings:{unit, squats, currency, channel,
          enabled:!enabled, token:'', clear_token:false}}, enabled ? 'Tips paused.' : 'Tips enabled.');
      }));
    }
    if (!isLabs) actions.append(control(linked ? copy.edit : copy.setup, edit, 'account-text-button'));
    if (linked) actions.append(control(copy.disconnect, () => {
      if (confirm(copy.confirmDisconnect)) submit('/api/donations/disconnect', {source}, copy.removed);
    }, 'tip-secondary'));
    actions.hidden = (isLabs ? dirty : !form.hidden) || !actions.childElementCount;
    if (isLabs && !dirty && (form.hidden || changed || saved)) edit();
  }
  return {
    update(value, worker, canConnect, revision) {
      if (!busy) update(value, worker, canConnect, revision);
    },
    draft: () => ({dirty, valid:!form.querySelector(':invalid'), rate:{...config,...readRate()}}),
  };
}

function setupTipPresets(amount) {
  const presets = document.querySelector('.tip-presets');
  for (const value of [1,5,10,25,50]) {
    const button = control(String(value), () => {
      amount.value = value.toFixed(2);
      amount.oninput();
    });
    button.value = String(value);
    presets.append(button);
  }
}

function updateTipAmount(amount, currency) {
  const code = document.getElementById('tip-currency');
  const presets = document.querySelector('.tip-presets');
  if (code.textContent !== currency) {
    code.textContent = currency;
    // The currency can be incomplete while editing a draft.
    const symbol = /^[A-Z]{3}$/.test(currency) ? new Intl.NumberFormat('en-US', {
      style:'currency', currency, currencyDisplay:'narrowSymbol',
    }).formatToParts(1).find(part => part.type === 'currency')?.value : '';
    const prefix = symbol && symbol !== currency ? symbol : '';
    document.getElementById('tip-symbol').textContent = prefix;
    for (const button of presets.children) button.textContent = prefix + button.value;
  }
  for (const button of presets.children) {
    button.setAttribute('aria-pressed', String(amount.valueAsNumber === Number(button.value)));
  }
}

function showTipPreview(amount, rules, {dirty,valid,rate}) {
  const label = document.getElementById('tip-preview-rate');
  label.textContent = copy.previewRate(dirty, rate.daily_limit > 0);
  label.dataset.dirty = String(dirty);
  updateTipAmount(amount, rate.currency);
  const ok = valid && amount.validity.valid;
  const active = rules.trigger_mode !== 'points';
  const quote = ok && active && bonusPreview('streamlabs', amount.valueAsNumber, rules, {streamlabs:rate});
  const total = quote ? quote.total : 0;
  const result = document.getElementById('tip-total');
  result.replaceChildren();
  if (ok) result.append(node('strong', '+' + total), ' ' + copy.squatUnit(total));
  document.getElementById('tip-breakdown').textContent = !valid ? copy.invalidRule :
    !ok ? copy.invalidAmount : !active ? copy.pointsOnly : copy.breakdown(quote);
}

let cards, warning;
export function renderDonations(data, request, refresh) {
  document.getElementById('tip-channel').textContent = '@' + data.user.login;
  const amount = document.getElementById('tip-value');
  amount.oninput = () => showTipPreview(amount, data.rules, cards.get('streamlabs').draft());
  if (!cards) {
    setupTipPresets(amount);
    const root = document.getElementById('donations');
    warning = node('p', copy.pointsOnly + ' ', 'tip-warning');
    const link = node('a', copy.rulesLink);
    link.href = '/dashboard/settings/rewards';
    warning.append(link);
    root.append(warning);
    const sources = ['streamlabs'];
    if (data.donations.streamelements?.token_configured) sources.push('streamelements');
    cards = new Map(sources.map(source => [source, providerCard(root, source, request, refresh, () => amount.oninput())]));
  }
  warning.hidden = data.rules.trigger_mode !== 'points';
  for (const [source, card] of cards) {
    card.update(data.donations[source], data.donation_status[source], data.streamlabs_connect_available, data.rules_revision);
  }
  amount.oninput();
}
