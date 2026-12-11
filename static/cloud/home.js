const debt = document.querySelector('#debt');
const event = document.querySelector('#event');
const cat = document.querySelector('#cat');
const resting = cat.getAttribute('src');
const modes = document.querySelector('#modes');
const sample = document.querySelector('#sample');
const reps = document.querySelector('#demo-reps');
const minus = document.querySelector('#demo-minus');
const plus = document.querySelector('#demo-plus');
const add = document.querySelector('#add');
const events = [
  {id:'sub', group:'paid', label:'1 sub', added:5},
  {id:'gift', group:'paid', label:'1 gift sub', added:5},
  {id:'bits', group:'paid', label:'100 Bits', added:3},
  {id:'tip', group:'paid', label:'$5 donation', added:5},
  {id:'reward', group:'points', label:'1 Channel Points redemption', added:2},
];
let total = 20;
let restTimer;
let orders = 0;
let available;

function selectedEvent() {
  return available.find(item => item.id === sample.value);
}

function updateButton() {
  add.disabled = !selectedEvent() || !reps.validity.valid;
  const amount = reps.valueAsNumber;
  minus.disabled = !selectedEvent() || amount <= Number(reps.min);
  plus.disabled = !selectedEvent() || amount >= Number(reps.max);
  add.textContent = add.disabled ? 'Add squats' : `Add ${amount} ${amount === 1 ? 'squat' : 'squats'}`;
}

function loadAmount() {
  reps.value = selectedEvent()?.added ?? '';
  updateButton();
}

function updateSources() {
  const mode = modes.querySelector('input:checked').value;
  const previous = sample.value;
  available = events.filter(item => mode === 'both' || item.group === mode);
  sample.replaceChildren(...available.map(item => new Option(item.label, item.id)));
  if (available.some(item => item.id === previous)) sample.value = previous;
  loadAmount();
}

modes.addEventListener('change', updateSources);
sample.addEventListener('change', loadAmount);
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

add.addEventListener('click', () => {
  const selected = selectedEvent();
  if (!selected || !reps.validity.valid) return;
  const amount = reps.valueAsNumber;
  total += amount;
  debt.textContent = total;
  const receipt = `${selected.label} · +${amount} ${amount === 1 ? 'squat' : 'squats'}`;
  orders++;
  const wantsFries = orders % 4 === 1;
  event.textContent = wantsFries ? 'Chat, can I get fries with that? 🍟' : receipt;
  cat.src = '/assets/home-cat-surprised.png';
  clearTimeout(restTimer);
  restTimer = setTimeout(() => {
    cat.src = resting;
    if (wantsFries) event.textContent = receipt;
  }, wantsFries ? 2500 : 1000);
});
