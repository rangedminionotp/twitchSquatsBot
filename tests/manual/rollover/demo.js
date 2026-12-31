const el = selector => document.querySelector(selector);
const count = el('#countdown'), result = el('#result'), frame = el('iframe');
const number = n => n.toLocaleString('en-US');
const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
el('#volume').oninput = event => el('output').value = event.target.value+'%';
el('form').onsubmit = async event => {
  event.preventDefault();
  const owed = el('#owed').valueAsNumber, volume = el('#volume').valueAsNumber;
  const controls = document.querySelectorAll('input,button');
  controls.forEach(control=>control.disabled=true);
  el('nav').hidden=true;
  try {
    const response = await fetch('/simulate',{method:'POST',body:JSON.stringify({owed,volume})});
    if (!response.ok) throw Error('Wait for the current countdown to finish.');
    const run = await response.json();
    el('#idle').hidden=true;
    frame.src=run.overlay;
    frame.hidden=false;
    el('#board').href=run.board;
    count.hidden=false;
    result.textContent='Checking '+number(owed)+' squats at midnight…';
    const deadline = performance.now()+run.seconds*1000;
    while (performance.now()<deadline) {
      const seconds = Math.ceil((deadline-performance.now())/1000);
      count.textContent=seconds;
      el('#clock').textContent='23:59:'+(60-seconds);
      await wait(50);
    }
    count.hidden=true;
    el('#clock').textContent='00:00:00';
    for (let i=0;i<30;i++) {
      const data = await (await fetch('/result')).json();
      if (data.status==='armed') { await wait(150); continue; }
      const entry = data.entries[0];
      result.textContent = entry ? entry.event+' · +'+number(entry.amount)+' squats · '+number(entry.details.before)+' → '+number(data.owed) :
        data.status==='skipped' ? 'Debt cleared! No penalty or animation.' : 'Pending review. No penalty applied.';
      el('nav').hidden=false;
      return;
    }
    throw Error('No settlement received. Check the local preview server.');
  } catch(error) { result.textContent=error.message; }
  finally { count.hidden=true; controls.forEach(control=>control.disabled=false); }
};
