import {json} from '../api.js';
import {$} from '../render.js';

export function initChallenge(ctx) {
  let queue, refreshing = false, busy = false, revision = 0;
  let loadError = false;
  const message = $('queueMessage');
  const workspace = $('liveConsole').closest('.workspace');
  let cat;
  let camera;
  function renderCountingMode() {
    let label = 'Checking queue';
    if (queue) {
      if (!queue.items.length) label = 'No set queued';
      else if (!queue.active) label = queue.items[0].started || queue.items[0].done ? 'Paused' : 'Ready';
      else if (!camera) label = 'Waiting for camera';
      else if (!camera.telemetry?.camera_live) label = 'Manual counting';
      else label = camera.ready ? 'Tracking' : 'Waiting for camera';
    }
    const badge = $('queueState');
    badge.dataset.mode = label;
    if (badge.lastElementChild.textContent !== label) badge.lastElementChild.textContent = label;
  }
  ctx.updateCountingCamera = state => { camera = state; renderCountingMode(); };
  // A running server may still have the previous static asset allowlist.
  // Animation is optional, so a missing module must not block the console.
  void import('../squat-cat.js').then(({createSquatCat}) => {
    cat = createSquatCat(document.querySelector('.cat-sprite'), document.querySelector('.cat-original'));
    cat.rest(queue?.items[0] && !queue.active ? !!(queue.items[0].started || queue.items[0].done) : false);
    if (typeof BroadcastChannel !== 'function') return;
    const motion = new BroadcastChannel('squat-capture:pose-depth');
    motion.onmessage = ({data}) => cat.follow(data);
    window.addEventListener('pagehide', event => { if (!event.persisted) motion.close(); });
  }).catch(() => {});

  function render(next, manual = false) {
    const previous = queue?.items[0];
    queue = next;
    const [current, ...upcoming] = next.items;
    cat?.rest(!!(current && !next.active && (current.started || current.done)));
    const complete = !!previous && !next.items.some(item => item.id === previous.id);
    if (complete || (previous && current?.id === previous.id && current.done > previous.done)) {
      cat?.rep({complete, manual});
      if (!busy) void ctx.refreshStats?.();
    }
    $('setDone').textContent = current?.done ?? '—';
    $('setTarget').textContent = current?.target ?? '';
    $('setSeparator').hidden = !current;
    $('setScore').setAttribute('aria-label', current ? `${current.done} of ${current.target} reps` : 'No current set');
    renderCountingMode();
    $('queueCount').textContent = upcoming.length;
    $('queueCount').hidden = upcoming.length === 0;
    $('queueStart').hidden = next.active;
    $('queuePause').hidden = !next.active;
    $('queueStart').querySelector('span').textContent = current?.started || current?.done ? 'Resume set' : 'Start set';
    $('queueStart').disabled = busy || !current || !ctx.canUseTwitch();
    $('queueStart').title = !ctx.canUseTwitch() ? 'Twitch event listener is not ready' : '';
    $('queuePause').disabled = busy;
    $('repPlus').disabled = busy || !next.active || !current;
    $('repMinus').disabled = busy || !current?.can_undo_rep;
    const progress = $('challengeProgress');
    progress.max = current?.target || 1;
    progress.value = current?.done || 0;
    progress.style.setProperty('--segment-width', `${100 / Math.min(20, progress.max)}%`);
    $('challengeProgressText').hidden = !!current;
    $('challengeProgressText').textContent = current ? '' : 'Add a set or wait for a reward redemption.';
    const list = $('queueItems');
    list.replaceChildren();
    for (const item of upcoming) {
      const row = document.createElement('div');
      row.className = 'queue-row';
      const name = document.createElement('div');
      name.textContent = item.viewer;
      const title = document.createElement('small');
      title.textContent = item.title;
      name.append(title);
      const target = document.createElement('strong');
      target.textContent = `${item.target} squats`;
      row.append(name, target);
      list.append(row);
    }
    if (!upcoming.length) list.textContent = 'No more sets queued.';
  }

  async function refresh() {
    if (busy || refreshing) return;
    refreshing = true;
    const requestRevision = revision;
    try {
      const next = await json('/api/queue');
      if (requestRevision !== revision) return;
      if (loadError) message.textContent = '';
      loadError = false;
      render(next);
    } catch (error) {
      if (requestRevision === revision) {
        loadError = true;
        $('queueCount').hidden = true;
        message.textContent = error.message;
        for (const id of ['queueStart', 'queuePause', 'repPlus', 'repMinus']) $(id).disabled = true;
      }
    } finally { refreshing = false; }
  }

  async function change(action, fields = {}) {
    if (busy || (action === 'start' && !ctx.requireTwitch())) return;
    revision += 1;
    busy = true;
    message.textContent = '';
    for (const id of ['queueStart', 'queuePause', 'queueAdd', 'repPlus', 'repMinus']) $(id).disabled = true;
    try {
      render(await json('/api/queue', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({action, ...fields}),
      }), action === 'rep' && fields.delta === 1);
      if (action === 'start' || action === 'pause') await ctx.cameraControl();
      if (action === 'rep') await ctx.refreshStats();
    } catch (error) {
      message.textContent = error.message === 'Choose start or pause'
        ? 'Restart Squat Capture to enable manual queue controls.' : error.message;
    }
    finally {
      busy = false;
      $('queueAdd').disabled = false;
      if (queue) render(queue);
    }
  }

  $('queueStart').onclick = () => change('start', {manual: true});
  $('queuePause').onclick = () => change('pause');
  $('repPlus').onclick = () => change('rep', {item_id: queue?.items[0]?.id, delta: 1});
  $('repMinus').onclick = () => change('rep', {item_id: queue?.items[0]?.id, delta: -1});
  $('queueAdd').onclick = () => {
    const input = window.prompt('How many squats in this set? (1–100)', '10');
    if (input === null) return;
    const target = Number(input);
    if (!Number.isInteger(target) || target < 1 || target > 100) {
      message.textContent = 'Enter a whole number from 1 to 100.';
      return;
    }
    void change('add', {target});
  };
  function setFocus(active) {
    workspace.dataset.focus = String(active);
    $('focusMode').setAttribute('aria-pressed', String(active));
    $('focusMode').querySelector('span').textContent = active ? 'Exit focus' : 'Focus mode';
  }
  $('focusMode').onclick = () => setFocus(workspace.dataset.focus !== 'true');
  document.addEventListener('keydown', event => {
    if (workspace.dataset.page !== 'live' || document.body.dataset.authView !== 'dashboard' || event.repeat ||
        event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || document.querySelector('dialog[open]') ||
        event.target.closest?.('input, select, textarea, button, a, summary, [contenteditable]')) return;
    const key = event.key.toLowerCase();
    if (key === 'f') $('focusMode').click();
    else if (key === 'escape') setFocus(false);
    else if (key === ' ') (queue?.active ? $('queuePause') : $('queueStart')).click();
    else if (key === 'arrowleft') $('repMinus').click();
    else if (key === 'arrowright') $('repPlus').click();
    else return;
    event.preventDefault();
  });
  refresh();
  setInterval(refresh, 2000);
}
