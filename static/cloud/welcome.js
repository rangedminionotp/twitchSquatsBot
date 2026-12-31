// Local previews have no session, wallet, camera or event transport.
export const practiceMoves = [
  {id:'squat', name:'Squats', verified:true, reps:10, image:'/assets/lift-ready0.png'},
  {id:'arms', name:'Arm raises', reps:10, image:'/assets/arms.svg'},
  {id:'march', name:'Seated marches', reps:12, image:'/assets/march.svg'},
];

export const verifiedMoves = practiceMoves.filter(m=>m.verified).map(m=>m.name.toLowerCase()).join(' or ');

function modal(title) {
  const dialog = document.createElement('dialog');
  dialog.className = 'guest-modal';
  const heading = document.createElement('h2');
  heading.textContent = title;
  dialog.setAttribute('aria-label', title);
  dialog.append(heading);
  document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove(), {once:true});
  return dialog;
}

function control(dialog, name, click) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = name;
  button.onclick = click;
  dialog.append(button);
  return button;
}

export function practice(move) {
  const dialog = modal(move.name);
  const image = new Image();
  image.alt = '';
  image.src = move.image;
  const hint = document.createElement('p');
  hint.textContent = 'Follow the pace. Practice only · No camera, coins or saved reps.';
  const progress = document.createElement('strong');
  dialog.append(image, progress, hint);
  let timer, reps = 0;
  function pause() {
    clearInterval(timer);
    timer = null;
    toggle.textContent = 'Resume';
  }
  function draw() {
    progress.textContent = reps + ' / ' + move.reps;
    if (reps === move.reps) {
      pause();
      toggle.remove();
      hint.textContent = 'Practice complete! Nothing was saved.';
      exit.textContent = 'Done';
      exit.focus();
    }
  }
  function start() {
    timer = setInterval(() => { reps++; draw(); }, 1000);
    toggle.textContent = 'Pause';
  }
  const toggle = control(dialog, 'Pause', () => timer ? pause() : start());
  const exit = control(dialog, 'Exit', () => dialog.close());
  const hide = () => { if (document.hidden) pause(); };
  document.addEventListener('visibilitychange', hide);
  dialog.onclose = () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', hide);
  };
  draw();
  dialog.showModal();
  start();
}

function screen(clip, title) {
  const dialog = modal(title);
  const video = document.createElement('video');
  video.src = '/assets/' + clip + '.webm';
  video.autoplay = video.playsInline = video.muted = video.controls = true;
  video.onerror = () => video.replaceWith('Preview unavailable. Try again later.');
  dialog.append(video);
  control(dialog, 'Close', () => dialog.close());
  dialog.onclose = () => video.pause();
  dialog.showModal();
}

export function gallery(root) {
  const controller = new AbortController();
  async function load() {
    root.textContent = 'Loading kittens…';
    try {
      const response = await fetch('/assets/studio/assets.json', {signal:controller.signal});
      if (!response.ok) throw Error();
      const catalog = await response.json();
      root.replaceChildren();
      for (const [key, item] of Object.entries(catalog)) {
        if (item.group !== 'sub' || item.player !== 'video') continue;
        const button = control(root, item.title, () => screen(key, item.title));
        const image = new Image();
        image.alt = '';
        image.loading = 'lazy';
        image.src = '/assets/' + key + '-poster.webp';
        button.prepend(image);
      }
    } catch {
      if (!controller.signal.aborted) {
        root.textContent = 'Kittens unavailable. ';
        control(root, 'Retry', load);
      }
    }
  }
  load();
  return () => controller.abort();
}

if (globalThis.document?.body?.classList.contains('ef-home')) {
  const menu = document.querySelector('.explore-toggle');
  const nav = document.getElementById('explore');
  const compact = matchMedia('(max-width: 1060px)');
  function expand(open) {
    menu.setAttribute('aria-expanded',String(open));
    nav.classList.toggle('expanded',open);
    if (open) {
      document.querySelector('.home-profile').open=false;
      nav.querySelector('a').focus();
    }
  }
  menu.onclick=()=>expand(!nav.classList.contains('expanded'));
  nav.addEventListener('click',()=>expand(false));
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape' && nav.classList.contains('expanded')) {
      expand(false);
      menu.focus();
    }
  });
  function outside(e) {
    if (!menu.contains(e.target) && !nav.contains(e.target)) expand(false);
  }
  document.addEventListener('pointerdown', outside);
  document.addEventListener('focusin', outside);
  compact.addEventListener('change',()=>expand(false));
  const params = new URLSearchParams(location.search);
  const notice = document.querySelector('.session-notice');
  const messages = {cancelled:'Login cancelled. You can keep browsing.', restricted:'Streamer registration is restricted.', failed:'Twitch login failed. Please try again.'};
  if (Object.hasOwn(messages, params.get('login'))) {
    notice.hidden = false;
    notice.textContent = messages[params.get('login')];
  }
  const host = new URLSearchParams({flow:'welcome'});
  if (params.has('next')) host.set('next',params.get('next'));
  for (const link of document.querySelectorAll('a[href="/auth/twitch"]')) link.search = host;
  const profile = document.querySelector('.home-profile');
  if (profile.dataset.csrf) {
    document.querySelector('header .login').remove();
    profile.hidden = false;
    profile.onkeydown = e=>{
      if (e.key==='Escape') { profile.open=false; profile.querySelector('summary').focus(); }
    };
    profile.querySelector('button').onclick = async e=>{
      const button = e.currentTarget;
      button.disabled = true;
      try {
        const result = await fetch('/api/logout',{method:'POST',body:'{}',
          headers:{'Content-Type':'application/json','X-CSRF-Token':profile.dataset.csrf}});
        if (!result.ok && result.status!==401) throw Error();
        location.replace('/');
      } catch {
        button.disabled=false;
        button.textContent='Retry logout';
      }
    };
  }
  const sky = document.querySelector('.welcome-host img');
  sky.onerror = () => { sky.onerror = null; sky.src = '/assets/welcome-still.webp'; };
  const picker = document.getElementById('practice-picker');
  for (const move of practiceMoves) control(picker, move.name, () => practice(move));
  gallery(document.querySelector('.kitten-grid'));
  document.getElementById('theme-preview').onchange = e => {
    document.querySelector('.studio').dataset.scene = e.target.value;
  };
  const invite = location.hash.match(/^#\/play\/([A-Za-z0-9_]{1,32})$/);
  if (invite) location.replace('/play/'+invite[1]);
  window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
}
