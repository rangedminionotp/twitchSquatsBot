import {donations as copy} from './resourceProvider/donations.js';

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

function providerCard(root, source, request, refresh) {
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
  card.append(header, rule, actions, form, note, result);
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

  let currentRevision;
  function edit() {
    const editRevision = currentRevision;
    const setup = !isLabs && !config.token_configured;
    form.replaceChildren();
    result.textContent = '';
    actions.hidden = true;
    form.hidden = false;
    const fields = node('div', '', 'tip-fields');
    const unit = field(fields, 'unit', copy.amountLabel, config.unit,
      {type:'number', min:'0.01', max:'1000000', step:'any'});
    const currency = field(fields, 'currency', copy.currencyLabel, config.currency,
      {maxLength:3, pattern:'[a-zA-Z]{3}'});
    const reps = field(fields, 'squats', copy.countLabel, config.squats,
      {type:'number', min:'1', max:'100000', step:'1'});
    form.append(fields, node('p', copy.ruleHelp, 'account-muted'));
    const limits = {};
    if (isLabs) {
      const row = node('div', '', 'tip-fields');
      for (const [name,label] of [['per_tip_limit','Squats per tip'], ['daily_limit','Squats per day']]) {
        limits[name] = field(row, name, label, config[name], {type:'number', min:'0', max:'100000', step:'1'});
      }
      form.append(row, node('p', 'Limits include bonuses. Enter 0 for no limit.', 'account-muted'));
    }
    let channel, token;
    if (setup) {
      form.append(node('p', copy.elementsHelp, 'account-muted'));
      channel = field(form, 'channel', copy.channelLabel, config.channel, {maxLength:100});
      token = field(form, 'token', copy.tokenLabel, '', {type:'password', autocomplete:'new-password', maxLength:8192});
    }
    const save = node('button', setup ? copy.setup : copy.save);
    save.type = 'submit';
    form.append(save, control(copy.cancel, () => {
      closeEditor();
      if (setup) card.open = false;
    }, 'tip-secondary'));
    form.onsubmit = event => {
      event.preventDefault();
      submit('/api/donations', {source, rules_revision:editRevision, settings:{
        unit:unit.value, currency:currency.value.trim().toUpperCase(), squats:Number(reps.value),
        token:token?.value.trim() || '', channel:channel?.value.trim() ?? config.channel,
        ...Object.fromEntries(Object.entries(limits).map(([k,input]) => [k,Number(input.value)])),
        clear_token:false, enabled:setup || config.enabled,
      }}, copy.saved);
    };
  }

  async function submit(path, body, message) {
    if (busy) return;
    busy = true;
    result.textContent = '';
    const buttons = card.querySelectorAll('button');
    for (const button of buttons) button.disabled = true;
    try {
      const data = await request(path, body);
      if (data.url) {
        location.assign(data.url);
        return;
      }
      closeEditor();
      card.dispatchEvent(new CustomEvent('ratesChanged', {bubbles:true, detail:data.donations}));
      const next = data.donations[source];
      if (!isLabs && !next.token_configured) card.open = false;
      update(next, '', available, data.rules_revision);
      result.textContent = message;
      void refresh();
    } catch (error) {
      result.textContent = error.code === 'rules_conflict' ? error.message : message ? copy.failed : copy.connectFailed;
    } finally {
      busy = false;
      for (const button of buttons) button.disabled = false;
    }
  }

  function update(value, worker, canConnect, revision) {
    currentRevision = revision;
    const linked = value.token_configured;
    const enabled = value.enabled && linked;
    const live = enabled && worker === 'Listening';
    const retrying = enabled && worker?.startsWith('Disconnected');
    const label = !linked ? 'Not connected' : !enabled ? copy.inactive : live ? copy.connected :
      retrying ? copy.retrying : copy.connecting;
    if (status === label && available === canConnect && JSON.stringify(value) === JSON.stringify(config)) return;
    if (config && linked !== config.token_configured) closeEditor();
    config = value;
    available = canConnect;
    status = label;
    state.textContent = label;
    state.dataset.live = String(live);
    rule.textContent = copy.summary(value, linked);
    if (isLabs) {
      const limits = [];
      if (value.per_tip_limit) limits.push(value.per_tip_limit + ' max per tip');
      if (value.daily_limit) limits.push(value.daily_limit + ' max per day');
      if (limits.length) rule.textContent += ' · ' + limits.join(' · ');
    }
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
    actions.append(control(linked || isLabs ? copy.edit : copy.setup, edit, 'account-text-button'));
    if (linked) actions.append(control(copy.disconnect, () => {
      if (confirm(copy.confirmDisconnect)) submit('/api/donations/disconnect', {source}, copy.removed);
    }, 'tip-secondary'));
    actions.hidden = !form.hidden || !actions.childElementCount;
  }
  return (value, worker, canConnect, revision) => {
    if (!busy) update(value, worker, canConnect, revision);
  };
}

let cards, warning;
export function renderDonations(data, request, refresh) {
  const tip = data.donations.streamlabs;
  document.getElementById('tip-channel').textContent = '@' + data.user.login;
  document.getElementById('tip-currency').textContent = 'Tip amount (' + tip.currency + ')';
  const amount = document.getElementById('tip-value');
  amount.oninput = () => {
    const ok = amount.validity.valid;
    const active = data.rules.trigger_mode !== 'points';
    const quote = ok && active && bonusPreview('streamlabs', amount.valueAsNumber, data.rules, data.donations);
    const total = quote ? quote.total : 0;
    document.getElementById('tip-total').textContent = ok ? '+' + total + (total === 1 ? ' squat' : ' squats') : '';
    document.getElementById('tip-breakdown').textContent = !ok ? 'Enter a positive amount up to 1,000,000.' :
      !active ? copy.pointsOnly : quote.base + ' base + ' + quote.bonus + ' bonus' + (quote.capped ? ' · Limit applied' : '');
  };
  amount.oninput();
  if (!cards) {
    const root = document.getElementById('donations');
    warning = node('p', copy.pointsOnly + ' ', 'tip-warning');
    const link = node('a', copy.rulesLink);
    link.href = '/dashboard/settings/rewards';
    warning.append(link);
    root.append(warning);
    const sources = ['streamlabs'];
    if (data.donations.streamelements?.token_configured) sources.push('streamelements');
    cards = new Map(sources.map(source => [source, providerCard(root, source, request, refresh)]));
  }
  warning.hidden = data.rules.trigger_mode !== 'points';
  for (const [source, update] of cards) {
    update(data.donations[source], data.donation_status[source], data.streamlabs_connect_available, data.rules_revision);
  }
}
