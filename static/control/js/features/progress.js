import {json} from '../api.js';
import {$} from '../render.js';
import {sessionSupportData, supporterArt, supporterAvatarsUrl, supporterSummary} from '../state.js';

function supportIcon(pathData, viewBox = '0 0 24 24') {
  const namespace = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(namespace, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', viewBox);
  const path = document.createElementNS(namespace, 'path');
  path.setAttribute('d', pathData);
  svg.append(path);
  return svg;
}

export function initProgress(ctx) {
  document.querySelector('.stat.owed span').textContent = 'Total owed';
  document.querySelector('.stat.done span').textContent = 'Completed';
  document.querySelector('label[for="completedInput"]').textContent = 'Correct stream completed';
  $('counterMessage').textContent = 'Owed carries over. Stream completed resets on a new Twitch broadcast. Offline reps only reduce owed.';
  const sessionInfo = document.createElement('p');
  sessionInfo.className = 'hint';
  sessionInfo.setAttribute('role', 'status');
  document.querySelector('.stat-grid').after(sessionInfo);
  $('overlayUrl').value = location.origin + '/overlay';

  let latestStats;
  let showAll = false;
  let avatarRequest = '';
  let avatars = {};
  let previousView = '';
  function renderSupport() {
    const {added, viewers} = sessionSupportData(latestStats);
    const visible = showAll ? viewers : viewers.slice(0, 5);
    const url = supporterAvatarsUrl(visible);
    if (url !== avatarRequest) {
      avatarRequest = url;
      if (url) void json(url).then(result => {
        if (avatarRequest !== url) return;
        avatars = {...avatars, ...result.avatars};
        renderSupport();
      }).catch(() => {});
    }
    $('sessionAdded').textContent = added == null ? '—' : `+${added}`;
    $('supportSummary').textContent = supporterSummary(viewers.length, added);
    const list = $('sessionSupportRows');
    const viewAll = $('supportViewAll');
    viewAll.hidden = viewers.length <= 5;
    viewAll.textContent = showAll ? 'Show top five' : 'View all';
    viewAll.setAttribute('aria-expanded', String(showAll));
    $('sessionSupportEmpty').hidden = viewers.length > 0;
    $('sessionSupportEmpty').textContent = latestStats ? 'No support added in this stream yet.' : 'Waiting for stream data…';
    const signature = JSON.stringify([visible, visible.map(group => avatars[group.twitchUserId])]);
    if (signature === previousView) return;
    previousView = signature;
    const expanded = new Set([...list.querySelectorAll('details[open]')].map(detail => detail.dataset.viewer));
    const focused = document.activeElement?.closest?.('details')?.dataset.viewer;
    list.replaceChildren(...visible.map(group => {
      const item = document.createElement('li');
      const expandable = group.events.length > 1;
      const header = document.createElement(expandable ? 'summary' : 'div');
      header.className = expandable ? 'support-viewer-header' : 'support-viewer-header support-viewer-static';
      const picture = document.createElement('span');
      picture.className = 'support-avatar';
      picture.setAttribute('aria-hidden', 'true');
      picture.textContent = Array.from(group.viewer)[0].toUpperCase();
      const imageUrl = avatars[group.twitchUserId];
      if (imageUrl?.startsWith('https://')) {
        const img = document.createElement('img');
        img.alt = ''; img.referrerPolicy = 'no-referrer'; img.hidden = true;
        img.onload = () => { img.hidden = false; };
        img.src = imageUrl; picture.append(img);
      }
      const identity = document.createElement('span');
      identity.className = 'support-viewer-name';
      const name = document.createElement('strong');
      name.textContent = group.viewer;
      identity.append(name);
      if (group.topSupporter) {
        const title = document.createElement('small');
        title.className = 'support-rank support-rank-gold';
        const icon = supportIcon(supporterArt.crown, '0 0 20 20');
        icon.setAttribute('shape-rendering', 'crispEdges');
        title.append(icon, 'Top supporter');
        identity.append(title);
      }
      const contributions = document.createElement('span');
      contributions.className = 'support-summary-label';
      contributions.textContent = group.events.map(event => event.label).join(' · ');
      const total = document.createElement('strong');
      total.className = 'support-added'; total.textContent = `+${group.added}`;
      header.append(picture, identity, contributions, total);
      if (!expandable) {
        item.append(header);
        return item;
      }
      const chevron = supportIcon(supporterArt.chevron);
      chevron.classList.add('support-chevron');
      header.append(chevron);
      const disclosure = document.createElement('details');
      disclosure.dataset.viewer = group.key;
      disclosure.open = expanded.has(group.key);
      const events = document.createElement('ul');
      events.className = 'support-events';
      for (const event of group.events) {
        const row = document.createElement('li');
        const detail = document.createElement('span');
        detail.className = 'support-event-label';
        detail.append(supportIcon(event.iconPath), event.label);
        const count = document.createElement('span');
        count.textContent = `+${event.added}`;
        row.append(detail, count);
        events.append(row);
      }
      disclosure.append(header, events);
      item.append(disclosure);
      return item;
    }));
    if (focused) [...list.querySelectorAll('details')].find(detail => detail.dataset.viewer === focused)?.querySelector('summary').focus({preventScroll:true});
  }
  $('supportViewAll').onclick = () => { showAll = !showAll; renderSupport(); };

  function renderStats(stats) {
    latestStats = stats;
    $('owed').textContent = String(stats.owed_squats || 0);
    $('completed').textContent = stats.stream_status === 'live' ? String(stats.completed_squats ?? 0) : '—';
    $('lastStream').textContent = stats.last_stream_completed ?? '—';
    renderSupport();
    $('streamIndicator').textContent = stats.stream_status === 'live' ? '● Stream live'
      : stats.stream_status === 'offline' ? '● Stream offline' : '● Stream status unavailable';
    $('streamIndicator').dataset.live = String(stats.stream_status === 'live');
    for (const [id, key] of [['owedInput', 'owed_squats'], ['completedInput', 'completed_squats']]) {
      if (document.activeElement !== $(id)) $(id).value = String(stats[key] || 0);
    }
    sessionInfo.textContent = stats.stream_status === 'live' ? 'Live · counting this stream'
      : stats.stream_status === 'offline' ? ''
      : 'Twitch session unavailable · session counting paused';
    sessionInfo.hidden = !sessionInfo.textContent;
  }
  async function refreshStats() {
    try { renderStats(await json('/api/stats')); }
    catch {
      sessionInfo.hidden = false;
      sessionInfo.textContent = 'Counters unavailable · displayed totals may be outdated';
      $('streamIndicator').textContent = '● Stream status unavailable';
      $('streamIndicator').dataset.live = 'false';
    }
  }
  async function setCounter(field, input) {
    try {
      const value = Number($(input).value);
      if (!Number.isInteger(value) || value < 0) throw Error('Enter a non-negative whole number');
      renderStats(await json('/api/stats', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({[field]: value})
      }));
      $('counterMessage').textContent = 'Counters updated.';
    } catch (error) { $('counterMessage').textContent = error.message; }
  }
  $('setOwed').onclick = () => setCounter('owed_squats', 'owedInput');
  $('setCompleted').onclick = () => setCounter('completed_squats', 'completedInput');
  $('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('overlayUrl').value);
      $('copy').textContent = 'Copied';
      setTimeout(() => $('copy').textContent = 'Copy', 1200);
    } catch { $('copy').textContent = 'Select URL to copy'; }
  };
  ctx.refreshStats = refreshStats;
  refreshStats();
  setInterval(refreshStats, 10000);
}
