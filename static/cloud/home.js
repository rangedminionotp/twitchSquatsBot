import {homeDemo as copy} from './resourceProvider/homeDemo.js';
import {mascot, playSprite} from './mascot.js';
import {drawWrappedSky} from './wrappedSky.js';

const sky = document.querySelector('.scene canvas').getContext('2d');
if (sky) drawWrappedSky(sky, {recap:true});

const debt = document.querySelector('#debt');
const event = document.querySelector('#event');
const cat = document.querySelector('#cat');
const resting = cat.src;
const feedingSprite = new Image();
feedingSprite.src = mascot.fries.src;
const feedingReady = feedingSprite.decode().then(() => true, () => false);
const feedingStage = cat.parentElement;
const feedingFrame = document.querySelector('#feeding-frame');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const modes = document.querySelector('#modes');
const sample = document.querySelector('#sample');
const sampleValue = document.querySelector('#sample-value');
const sampleOptions = document.querySelector('#sample-options');
const sampleControl = sample.parentElement;
const reps = document.querySelector('#demo-reps');
const minus = document.querySelector('#demo-minus');
const plus = document.querySelector('#demo-plus');
const add = document.querySelector('#add');
const feed = document.querySelector('#feed');
const limit = document.querySelector('#demo-limit');
const limitToggle = document.querySelector('#demo-limit-toggle');
const limitOptions = document.querySelector('#demo-limit-options');
const limitPresets = [...limitOptions.querySelectorAll('button')];
const completedStatus = document.querySelector('#demo-completed');
const logRep = document.querySelector('#log-demo-rep');
const events = copy.events.map(event => ({...event}));
const eventIcons = {
  sub: 'm8 1.5 2 4 4.4.6-3.2 3.1.8 4.4L8 11.5l-4 2.1.8-4.4L1.6 6.1 6 5.5z',
  gift: 'M2 7h12v3H2z M3 10v4h10v-4 M8 7v7 M8 7C1 7 4 0 8 7c4-7 7 0 0 0',
  bits: 'M8 1.5 13.5 8 8 14.5 2.5 8z M2.5 8 8 10l5.5-2 M8 1.5V10',
  tip: 'M1.5 4h13v8h-13z M4 6H3.5 M12.5 10H12 M9.5 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0',
  reward: 'M14 8A6 6 0 1 1 2 8a6 6 0 0 1 12 0z M9 4.5 6 8h3l-2 3.5',
};
let total = Number(debt.textContent);
let restTimer;
let feeding = false;
let orders = 0;
let available;
let selectedId;
let completed = 0;
let day;
let midnightTimer;

function displayTotal() {
  debt.textContent = total;
  // Keep the full number within the left half of the landscape.
  debt.style.setProperty('--digits', Math.max(4, debt.textContent.length));
}
displayTotal();

function resetDayIfNeeded(now) {
  const localDay = now.toDateString();
  if (day !== localDay) {
    day = localDay;
    completed = 0;
  }
}

function updateRepControls() {
  resetDayIfNeeded(new Date());
  const cap = Number(limit.value);
  const reached = cap > 0 && completed >= cap;
  logRep.disabled = !limit.validity.valid || reached || total <= 0;
  feed.disabled = feeding || total <= 0;
  completedStatus.textContent = !limit.validity.valid ? copy.invalidLimitStatus
    : reached ? copy.limitReachedStatus(completed, cap)
    : cap ? copy.limitedStatus(completed, cap) : copy.completedStatus(completed);
}

function scheduleMidnight() {
  clearTimeout(midnightTimer);
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  midnightTimer = setTimeout(() => {
    updateRepControls();
    scheduleMidnight();
  }, next - now);
}

function selectedEvent() {
  return available.find(item => item.id === selectedId);
}

function eventIcon(pathData) {
  const namespace = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(namespace, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(namespace, 'path');
  path.setAttribute('d', pathData);
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
}

function showSampleOptions(open) {
  sampleOptions.hidden = !open;
  sample.setAttribute('aria-expanded', String(open));
  if (!open) return;
  const bounds = sample.getBoundingClientRect();
  const roomBelow = window.innerHeight - bounds.bottom;
  const openBelow = bounds.top < sampleOptions.scrollHeight + 8 && roomBelow > bounds.top;
  sampleOptions.toggleAttribute('data-below', openBelow);
  sampleOptions.style.maxHeight = `${Math.max(0, (openBelow ? roomBelow : bounds.top) - 8)}px`;
  sampleOptions.querySelector('[aria-pressed="true"]')?.focus();
}

function selectSample(item) {
  selectedId = item.id;
  sampleValue.replaceChildren(eventIcon(eventIcons[item.id]), item.label);
  for (const option of sampleOptions.children) {
    option.setAttribute('aria-pressed', String(option.dataset.eventId === selectedId));
  }
  loadAmount();
}

function updateButton() {
  add.disabled = !selectedEvent() || !reps.validity.valid;
  const amount = reps.valueAsNumber;
  minus.disabled = !selectedEvent() || amount <= Number(reps.min);
  plus.disabled = !selectedEvent() || amount >= Number(reps.max);
}

function loadAmount() {
  reps.value = selectedEvent()?.added ?? '';
  updateButton();
}

function updateSources() {
  const mode = modes.querySelector('input:checked').value;
  available = events.filter(item => mode === 'both' || item.group === mode);
  showSampleOptions(false);
  sampleOptions.replaceChildren(...available.map(item => {
    const option = document.createElement('button');
    const check = eventIcon('m3.5 8 3 3 6-6');
    check.classList.add('demo-event-check');
    option.type = 'button';
    option.dataset.eventId = item.id;
    option.append(eventIcon(eventIcons[item.id]), item.label, check);
    option.addEventListener('click', () => {
      selectSample(item);
      showSampleOptions(false);
      sample.focus();
    });
    return option;
  }));
  selectSample(selectedEvent() ?? available[0]);
}

modes.addEventListener('change', updateSources);
sample.addEventListener('click', () => showSampleOptions(sampleOptions.hidden));
sampleControl.addEventListener('focusout', event => {
  if (!sampleControl.contains(event.relatedTarget)) showSampleOptions(false);
});
sampleControl.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !sampleOptions.hidden) {
    showSampleOptions(false);
    sample.focus();
    event.preventDefault();
  }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  event.preventDefault();
  if (sampleOptions.hidden) {
    showSampleOptions(true);
    return;
  }
  const options = [...sampleOptions.children];
  const index = options.indexOf(document.activeElement);
  const step = event.key === 'ArrowDown' ? 1 : -1;
  options[(index + step + options.length) % options.length].focus();
});
function saveAmount() {
  const selected = selectedEvent();
  if (selected && reps.validity.valid) selected.added = reps.valueAsNumber;
  updateButton();
}

function stepAmount(delta) {
  const selected = selectedEvent();
  if (!selected) return;
  const current = reps.validity.valid ? reps.valueAsNumber : selected.added;
  reps.value = Math.max(Number(reps.min), Math.min(Number(reps.max), current + delta));
  saveAmount();
}

reps.addEventListener('input', saveAmount);
minus.addEventListener('click', () => stepAmount(-1));
plus.addEventListener('click', () => stepAmount(1));
updateSources();
updateRepControls();
scheduleMidnight();
function toggleLimitOptions(open) {
  limitOptions.hidden = !open;
  limitToggle.setAttribute('aria-expanded', String(open));
  if (open) {
    for (const button of limitPresets) {
      button.setAttribute('aria-current', String(limit.validity.valid && Number(limit.value) === Number(button.dataset.limit)));
    }
    (limitOptions.querySelector('[aria-current="true"]') || limitPresets[0]).focus();
  }
}

limitToggle.addEventListener('click', () => toggleLimitOptions(limitOptions.hidden));
for (const button of limitPresets) {
  button.addEventListener('click', () => {
    limit.value = button.dataset.limit === '0' ? '' : button.dataset.limit;
    toggleLimitOptions(false);
    limitToggle.focus();
    updateRepControls();
  });
}
document.addEventListener('click', event => {
  if (!sampleOptions.hidden && !sampleControl.contains(event.target)) showSampleOptions(false);
  if (!limitOptions.hidden && !limitToggle.parentElement.contains(event.target)) toggleLimitOptions(false);
});
limitToggle.parentElement.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !limitOptions.hidden) {
    toggleLimitOptions(false);
    limitToggle.focus();
    event.preventDefault();
  }
});
limitToggle.parentElement.addEventListener('focusout', event => {
  if (!limitToggle.parentElement.contains(event.relatedTarget)) toggleLimitOptions(false);
});
limit.addEventListener('input', () => {
  toggleLimitOptions(false);
  updateRepControls();
});
window.addEventListener('focus', () => { updateRepControls(); scheduleMidnight(); });
logRep.addEventListener('click', () => {
  updateRepControls();
  if (logRep.disabled) return;
  completed++;
  total--;
  displayTotal();
  clearTimeout(restTimer);
  event.textContent = copy.repReceipt;
  cat.src = resting;
  updateRepControls();
});

feed.addEventListener('click', async () => {
  if (feeding || total <= 0) return;
  clearTimeout(restTimer);
  feeding = !reducedMotion.matches;
  total--;
  displayTotal();
  updateRepControls();
  event.textContent = copy.feedReceipt;
  cat.src = resting;
  if (!feeding) {
    return;
  }

  if (await feedingReady) {
    const animation = playSprite(feedingFrame, mascot.fries, {reduced:reducedMotion.matches});
    feedingStage.classList.add('is-feeding');
    await animation?.finished;
    animation?.cancel();
    feedingStage.classList.remove('is-feeding');
  }
  feeding = false;
  updateRepControls();
});

add.addEventListener('click', () => {
  const selected = selectedEvent();
  if (!selected || !reps.validity.valid) return;
  const amount = reps.valueAsNumber;
  total += amount;
  displayTotal();
  updateRepControls();
  const receipt = copy.receipt(selected.label, amount);
  if (feeding) {
    event.textContent = receipt;
    return;
  }
  orders++;
  const wantsFries = orders % 4 === 1;
  event.textContent = wantsFries ? copy.fries : receipt;
  cat.src = mascot.surprise.src;
  clearTimeout(restTimer);
  restTimer = setTimeout(() => {
    cat.src = resting;
    if (wantsFries) event.textContent = receipt;
  }, wantsFries ? 2500 : 1000);
});
