export const $ = id => document.getElementById(id);
let revealWorkspace = () => {};
export function jumpTo(element, options = {}){revealWorkspace(element, options);for(let parent=element.parentElement;parent;parent=parent.parentElement){if(parent.tagName==='DETAILS')parent.open=true}element.scrollIntoView({behavior:'instant',block:'start'});element.focus({preventScroll:true})}
// Same-document history: moving between workspaces never reloads editable forms.
export function createWorkspaceHistory(history, {validPage, snapshot, render}) {
  const read = state => validPage(state?.squatWorkspace?.page) ? state.squatWorkspace : null;
  let view = read(history.state) || {page:'live',scrollY:0};
  function write(value, method) {
    view=value;
    history[method]({...history.state,squatWorkspace:value},'');
  }
  function save(extra = {}) { write({...view,...snapshot(),...extra},'replaceState'); }
  if (!read(history.state)) write(view,'replaceState');
  return {
    go(page, {fromSettings, focusId} = {}) {
      if (!validPage(page) || page===view.page) return false;
      const returning = view.page==='settings' && !!fromSettings;
      save(returning ? {connectionTarget:fromSettings} : {});
      write({page,scrollY:0,focusId,returnToSettings:returning},'pushState');
      render(view,false);
      return true;
    },
    back() { if (view.returnToSettings) { save(); history.back(); } },
    restore(state) {
      view=read(state) || {page:'live',scrollY:0};
      render(view,true);
    },
  };
}
export function diagnosticRow(parent,title,detail,good=false){const row=document.createElement('div');row.className='status'+(good?' good':'');const head=document.createElement('strong');head.textContent=title;const body=document.createElement('div');body.textContent=detail;row.append(head,body);parent.append(row)}
export function renderConnectionHealth(parent, health, providers = {}) {
  const activeRow = document.activeElement?.closest?.('.connection-row');
  const focusedTarget = activeRow && parent.contains(activeRow) ? activeRow.dataset.target : null;
  parent.replaceChildren();
  const targets = {Twitch:'login','Channel Points':'reward','Subs / gifts':'subs_settings',Bits:'bits_settings',Streamlabs:'streamlabs_settings',StreamElements:'streamelements_settings'};
  const labels = {connected:'Connected',ready:'Listening',disabled:'Disabled',connecting:'Connecting',disconnected:'Disconnected',attention:'Not listening'};
  function row(name, state, detail = '') {
    const normalized = String(state || 'unknown').toLowerCase();
    const good = ['connected','ready','listening'].includes(normalized);
    const disabled = normalized === 'disabled';
    const targetId = targets[name];
    const line = document.createElement(targetId ? 'a' : 'div'); line.className = 'connection-row';
    if (targetId) {
      line.href = '#' + targetId;
      line.dataset.target = targetId;
      line.title = 'Open ' + name + ' settings';
      line.onclick = event => {
        event.preventDefault();
        const target = $(targetId);
        if (!target) return;
        const connection = target.querySelector?.('.support-connection');
        if (connection) connection.open = true;
        jumpTo(target, {fromSettings:targetId});
      };
    }
    const title = document.createElement('strong'); title.textContent = name;
    const badge = document.createElement('span'); badge.className = 'connection-status';
    badge.dataset.tone = good ? 'good' : disabled ? 'muted' : 'warning';
    badge.textContent = labels[normalized] || (good ? 'Listening' : 'Check connection');
    line.append(title, badge);
    if (!good && !disabled) {
      const note = document.createElement('p'); note.className = 'hint';
      note.textContent = detail || String(state || 'Status unavailable'); line.append(note);
    }
    parent.append(line);
    // Polling should not remove keyboard focus from a settings shortcut.
    if (targetId && targetId === focusedTarget) line.focus({preventScroll:true});
  }
  row('Twitch', health.connection.state, health.connection.message);
  if (health.stream) row('Stream counter', health.stream.state, health.stream.message);
  for (const item of health.listeners) row(item.name, item.state, item.message);
  for (const [name,state] of Object.entries(providers)) row({streamlabs:'Streamlabs',streamelements:'StreamElements'}[name] || name,state,state);
}
export function escapeHtml(s){const d=document.createElement('div');d.textContent=s;return d.innerHTML}
// Bundled standing-frame fallback also works while the local server is being upgraded.
const catSpriteFallback = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAABRAAAABICAYAAACOedm5AAAACXBIWXMAAAPoAAAD6AG1e1JrAAAVhklEQVR4nO2dQY4ktxFF6wRGL+cCBrQdwJvZ6yK6gw/gY3gjwKewF5KuYMA6iADDi16WUYLTk52TSQbJIPmD+T5AeKzpzqp6FWQmX8VkPR6EEEIIIYQQQgghhBBCCCGEEEIIIYQQQgghhBBCCCGEEEIIISR4nv/+x3P2c1AOfAghhBBCCCGEEEKIa97+8OmZG6qCbMRzhw+5VTDQhBBCCCGEEEKIfkbv31+C7P0/z+dPf/s4/vLDv34fKgLxxeU4Rjx3+JCmYKDXCoKVEEIIIYQQQtYM+/c1BOJVByICcT6fNzpY40+wmYaeAlonCFZCCCGEEEJI1LB//8jibFgcwfbfH8EEWck/a27ho5KefM7yFojP3o0Ne+6RAL2Cob/mgmAtr59IcnhEEKyEEEIIIYTohv37RxZ//fNv/x8RBeI+VkF2fM09+CjGm0/tYzzu4scw0Gsb6FcQrNdcEKzl9YNgveZDCCGEEEJIz7B//9RVkG0/ezY89/nWx1ESiNt/X51P9A7Nfdw7NDHQ6xcQLb6+fFrfjyj1g2C1c9r+jGAlhBBCCCE9w/69b4fd689f/vT96fAWZJbHURSI8HlK7t+HdGhi6GnxvbuhR7D68ml9P6LUD4LVzmn7M4KVEEIIIaQt7N/77N/3P3clyLbuN49R8jgKAhE+TzpYvRYgDDQt0NxD4XqBRrByi4A7CtZZN/GNJikRrIQQQggpCfv3PoJs/09kU2LPc1geR0UgwueJH2spIAw0BeR1Alv9HgrcpJYO1rt+C9grdLCm2SBYy+onkhwmhBBCeoT9e5/91y9///X3kWuQ2n6udVgfR2V/Cp8nfqylgDDQFFBL/ewXMDpYEax0sK7bwbpPyYdTCNZ73yLgFQSrjdH2ZwQrIYTcI+zf+/4T3dz+1HNYH0dBIMLniR9rKSAMNAXksQBxjwkEKx2sdLDe+R6s+yBYvw0drNdBsOaDYLXzIYTECfv3/oJMbagJRLWhwOeXm3SwYqApIO6hIHiPCQQrHawt9bOvP24RsJ5ARLDSwboFwXodBGs+CFY7H0KU4iGA6LC7vj7c9oRnUub1d17vo/VxVPan8Hkyv7wWILWhMMFYoDH0LfXDLQIQrB4n+NwFotcFkPVxVNbn4/PhHqwI1pJriIdoaq/dvB/jIRQE6zWX4xjx3lqu4R9CQbDa+ZCxYf/eX5Adf24b3gLR8jhq18/wed7aj2GgafFFsAoK6Lu0QCNY6WCdLRARrAhW7sF6Pb9qLkIfokGwfhsE63kQrLYgWO18vOMhgM6ugbZjrNphdybqogiy3HOHz/z96eMm8wsDTQFNF4hqQ0GQ7Qf/xADBSgdrn/nFPVgRrHSwcg/WO98ioFQgno2Sx1udT+vjReGDYLVz2v5s2X+UvAcegkNNkI24hUuJQFQTQBaBaK0p+OT5ML8+lQtEDD0FhKHXEIhqA8Gq/y1pdLCm+XCLAASrxwXi2UU/twjgFgERBNBZRm3gI/FBsPryaX0/otTPCMHK/v23KmYrC8TW5wKfjyzwY5/SArGnofeYZPsvuJhh6CkgDD0t0F/ng4IgUx5qfOhgRbDSwdpnftHBimClg5UOVgRr2fWhdf8VWSCOEKzs3+vqZ2W/0fp84PORBX7s03NKAe0vsmuLeTv+1Wa49wSjgBCsMwTQvv7P6nmlf2LAPSYQrAhWLQFNBysdrC31g2Clg9Xj/L7fqB+HpyiyPo7K+vwQTQ8+NR/SPm7ewcr+Pc0nN5T9hvW51wY+eT4/4cfGAPruj5+rJ9l27O0Yqxl6BGvMT3hKFu2rC8SS+lETiBY+CFYdPpa696gf6/xS2IApDzU+dLAiWOlg7TO/6GDNC0RuEYBgRbDaw/7dL2p+Q+0LgO7I5w0/lgeUGyUF9Lo4KH2jt+O+frdUIFqfe20ooHF8WhcIOlhtjBCseUYIVh8+CoLsuD4gWBGsCFa/+UUHKx2sLfWDYKWD1eP8vnoH69VzYf/uEzW/EVEgrsbnjfnlF2sBlRTRvngooDwjBGuaER2s+bk2q8P3ajH2ENB0sNLBGrHDF8FKB2vLUKif1Dnl7ENCj2F9HAU+CFYEq8f8ooP13h2sowTQSvv3feCTZrONVern+ePPQ2vtPRif4SkBtIeUGkeBEBnQHQvIcrGv+glGyXNX6NDkFgF0sCJYuUVAaq3hHqx0sHKLAC2BWCM+WweC9dfLkeOz/zmF+tnvl66ed26fVTosj6PCZ/9zqeftNbdKHieqQFxx/w6fcyZXI3r9KAvEnwT4DE8poA1Sahx/PjIgCsiPj/W9RrDa6xLBmmdEB2uekXV9LpHnlljPITWCng5WzQ7N3Hs7YoOqzEdhA79/3iOu26yPo8JHeajxQbB+y4cOVgTr6A4yhf27pwCCz334vOrmOB4D8h6Ez7RYAHmMqIAoIF8+dzP0CNbzRbSUT+n7jGC1M0Kw5hlZ15+zCwQEK19yhWDNr0UI1vw6hGBFsNaKZavIVRDQdxGsIzrIlPbvHuLnTnye//zh+RotrFJ/H51P77wH4zM8KoBSAz66BYRg9eWDYKWDFcHKLQJSKZGUufWn9QIFwWpjVCKALB2aVx/IWDfwJfWj1qFJBysdrGf1g2ClgzWaYB3RQTZKcKT28D06yKLxSTG64nMngWhxQHcViO+ifkwGUGphnwlJhc/2XNSKSImPYhCsvnwQrAhWBCuCNRUE60cWZ8NDQHtdeyBYbYwQrD58FDrs9s97xHUtgtVHro4UiJEEkHUP7y2AovDZP5cUozsLshoH1CpYo/BR9WNJQGcvdHvDrkCk/j71RqgCUikg1SJS4bM9FwQrgnWle0wgWP34WN/r7Ziq9WM5Z5byKX0de0YlfEqeu0KH5vbaat7j7dilfDz/CXxvPq31TwerjREdrHlGCFYfPgjW9PocRSCO2r/n9qaqAnEkHysjJYGoWD9KAvE7J7cRyo8dYSsU0BHGfoGevcGPPsFm8vGcZLkNGILVtkFVk6wq9fMQDR2svnz268XVOAqWu9SP9bUgWO3cEax5RiXzC8E6ls/V9SYdrF/5cIsAvuSql0CMtn+fvYdv4bN/3WcMcn9fsn+fxUiRjwqbCPNruh9rBdS6ic8BOl6YXAHqZZ3VC0iiiMT4IFj9WujvLhARrOsKsv16mRp0sCJYEaxl86t0nUCw2hmVnL8QrAjWszqig1Wzg3W1/bt1D6+6f+/B52zflWN0Jz7Uz2d9P7aJmf2wFND+pp6nwud/NzE9/bvD76YAbX+2AuoVJlhfPgjWOYJVVbIqCUQEK4K1VUCrBcHqy2e/ntLBSgcrgpVbBBxTInG5RcC978G6yv599h4+Ap+ZjCLwoX4+yfuxIgE0agOvAIgJZue0//98guHLZ1SHpkoXqwofBCuCtVVAb/XMLQIQrHf8J/AI1jQf63vNLQLsdcktAvKMStafEvlZGwTrevt3hT18Dz4peVbKR4GRMp/ZbJTnlwIbeUBXk061A/FOCzSC1c5JTbCu1EKPYEWwqq3PdLDyJVce9aMYOlh9+ew/sKKDFcFKBysdrCvtT2fv4aPwmcUoCh/q53tJP/ZNLC30nqNUII6GwwSLzQfBus4nYAhWBGsuKgKaDta0IFO8PYCSgFbrXFXj8xANgtWXD4L1mo91LtDBGruDNeL+XWkPH4GPCiNVPgpslPgospHZwF8Bmg5HqIBUikhdIF69P3wC9pXR63+5BweCtUSQHecTHaxpPtwiIM1n1vp8jML5S1WuKvFBsKb5PESDYPXlY5kPx/PzXQT9KoI1+v5daQ+vwkdl/67Kh/r5HNKPSRaQEiBFPkqMEKwxBessyarMB8Gqy6emfkatzwhW2wW0mlxV/RIwBCKCteT8pSpXlQT0QzQIVl8+CNY196f7L/4oicL1Ye68j0CM6Te+m1Q/KmyaAW3fwJP6Jp7ogBQLSIkRfOr59Bi1ApEOTQQrgjXut+wpC9bjsLC50z1YVeWqIh8Eaxkf5evDkQJRUa4q8XmIBsEad/8eXSD24rPK/j1S/azI511h3VYApDq5VPisOsFqLoLutEB78lGtIQRrnA7N3OZeTZCN5jNTIPIlV3ZOqutzSd0gWBGsZ/WDQLQL1tnXhirnLwTrmoJ19v5dgd1d+EQWrNTP5yo+s+fWhwI6G5YTk7V49iexs02XKiAmmD4fVTmmtEFVXaRV+KjWEII1jkBEsOb5zJCrW90cR65+zrpQe3WwzmRz5KS6PisIVuUOTbXuVTU+CET4rCpY2b/H46MkEBX5KMyxd/jEAqSycVflozrB+ARDl49yDalsUBGsCNbUZrNVIHKLgOvzPHzmC0QEq52T4vmrtHbuJlgV5aoSHwSr7UNA9qfs3/Eb+J83/NjHk9hxjLoAUthURBKI8EGwlm4wFMRGbn4hWP35IFjHbuAV55hqB+ssPqodrCrXQcp8ZgrWjc2x00Ohg1WBzZ6R4vmrlA2Cdf61oVL9qArEV9i/w4f6YX65ZztZlv7eDIGouji/wgKdZoNgjcNHSW6oCET45C+gU50dUevHc4OhWkPqfJTrZ6RgVakdZYGocK2oyEdFIKoKVgU2e0aK6zOCVa+Dlf07fKgf5teXWdc8rQuQ10VQ6gLaAqfmNVjCAu0TBGscgagiNlT5qDFCsOrziSrIRm5Q4RPzW/YQrG18RglEBbmqKlhVBCKC1cZI8fw1Q7Cyf4cP9aPrf94W92PdNvY9xxmc2jc6FwqoL58RJ3iVC+dUEKxxBKJaDanxUWOkIBDhk9+ArVg/dxeI8NEQrKpyPlc/njVk5TN77UGwptnQweqTO+zfW3J3PrnHuzufXOAjCOjqhE7xzJlgCNa+fBCsX3lwD9Z0rZwNBKseH4VN6ln9IFh1+Rz/u0rttPJBsI7hE1kgeg91gVjKB8E6n49KB2tJ2L/DJ5pAjOJ/XoFPo+TY3nDrF6/si+RqPIJk/1q9Jo/lWFEm2Cw7f8YIwcotAlIbMDpY0xtUdUZqAhE+tk29Wv0oClb4IFgR0L6CVXV9RrDW8bmbYC0VQHfdv6/CZ7vH68MpRxF+xSkKn1l5h08ejqWAWn4nYiyvs2aCWSbZI0gQrHk2VmlsHdZjIVh17jFBB6tP6GBNs0GwxuGDQESwlgqyK8mhcM2o0MG66vzqwUdFkFn49BhR+KSuSdm/r8PHWyCuxmdG3uFjA2QRXaW/F72ASkVgrXh8BA2C1cYnt6msEYi540XoYEWw2vmUiI4SsRFVsO4/qOm1ATvjo9qduQXBGkcgqtWQGp+VBBAdrPBRE4grza8efGavz5YOsjvv3+Fj53T1d5Hqp5dgTSUSnynZv9D94pl7oUdAx99dAVCOTQmfFRkhWPNsSgT0sYO19ncj1NTZa0Sw6vBRvgdrq+hoERsWRt5savgcGfXYgOWkj9LmdEvNOustoFUZqQlE+CBYU/VzJ0GGgPZfn6PUj1UA3XX/Dp/6RKqf2QLxizifKQFQG5tcAa1cRAjWNjYlC9BqNVTCp0SwXvGJJFivXp+3QEwdU7WDNfXe9+BTwkhBsJ6JQ0+RmDp2BMF6Jlc9uORqRl0eKvFRZYRgjcVHRQAd+SAQ4VMSBBl87uB/jt9ar5B3IT5ysXwCnwN09btKJ+7atLahrt7GimCtZ5ObI1fza5WFCD5tbM5qyNpZZZGsj4BsPAVi7tjqgnU2H0XBetWV6SnKcse3MPJm48Gnh0A84xNRHvbik5JkaoyuxHMJn5U7WBX5qAjW43ULgtXOLVc/V+/tnfbv8InBR00gvovxkYtFcKVe5J0EWU0BWIpoVT6W17dy/bTOrf0xVmSU4+NRP1H51HRnXh3jjE9kCV0iV2sFa4oRgjWuYLV+4NU6UjUUQbAen3up6Mitx2cy44q/imDNiflWLmecLDV0ZDRjfuXEWE8+1jk5W5BZ14zeAnE/9xT4WNjM4HNkpHh9pLZ/VxVA8NHm86qb43gI5F2Ej2wQQHk2VwVgffNbJeTdBWtUPl6Lx6qLEIK1no3X/IpYQxY2xw1CTrBajxeBkZVPq2C94qMsWJUEIoI1lmC1dvZa54tl3apl5M0mx8cyr1q5nHGyzDMlwarKR0Egbs9ztkAs/UBsZtT27yriZwt84LNS/cgFQP3YeB/njoJ1BT6pi5cSPq2c1QKfOjbe9ROthkrlau4Ev5pkRbC2sznbZF4J1lrJ+gi87ngJ1hxvpQ7WknWnF58UI8s3ks4UiKVzxfL6a0Q9glVLsFr+RUFvwZqrIdVzv8r+PXIHmSefqzUSPrao1I3a/JKMx8bSc6OrFgQifHrVT+mc8DyWSuBTx8a7fqLVUI9zzkqStUQClQrW6Hxq5epVB+tqXawI1jgCUUmw1syrXnyuGKkI1hyX3GsrYWxd346vw5NLjo91XrVyKT2mimCNtH9XEkAz+OTWlbvziZR3+NgAtbz5K228jkEgwqdX/SAQ4TNi7el1vJlBIMKnV+0cr3usHb6rdLHWSLISwRqZT4lcPZNeqQ7WEnmUY4RATDOCj5ZgLV1zLHPE41ijBesK+/deguz548/P1yj5nTvxqckMPr1uP9Ij74L1IxUEGXyonznzC4EInxFrc6/jzUyPk/JKn6TCp41NS/1EFmQ1r+NOgrXkNZwJw7PjnQnFGqkRXa5aBauHZEUgavHxqJ3SUVNDvQWrNzfrOhHh2rCXQFyFT01m8FGYN9ZQPxk4owFZLzgj8Cm5kMtdHK7Ip6Z+7sSnh0CEz1p8ZghE+MBn9fqxdrx4zq/Sa4aZgU8bm171o7xZtQrQq3OyVbBaj63GqYZPjWD14DNLIFrrf4RATDFSECDs3+HTIlipn3TgYwCTW2BrBWLu2Eon9lo+LReId+FT8lruyIf6gQ/1w/xi/WF9Vgnnrzwf72ufVa5/Stj05KPKqIZPjWCNyOcoEUs4XfE6+5mSY6sI1n3Yv8OnRSBSP+nAJwOnZlGeddwVL4DgAx/qh/nF+sP6zPlrbDi/w4f6YX7NCuvPfMF6p/0X+3f4UD/2ML+MgM7u5XActYKsx7FHBT7woX6YX6w/rM+cv8adG0eF8zt8qB/mF+sP6zPnr3HnxlHh/A4f6mfABDt+MnM2agVij2OPCnzgQ/0wv1h/WJ85f407N44K53f4UD/ML9Yf1mfOX+POjaPC+R0+1E/H0EIPH+qH+TUrrD/woX6YX6w/2hswbuECH+qH+cX6oxXWZ/hQP8yvqbF8wnB1T4mZxx4V+MCH+mF+sf5ohvUZPtQP84v1RzOsz/ChfphfrD+aYX1OBz6EEEIIIYQQQgghhBBCCCGEEEIIIYQQQgghhBBCCCGEEEIIIYQQQgghhBBCCCGEEEIIIYQQQgghhBBCCCGEEPLwzX8BC7HvjaVJGvcAAAAASUVORK5CYII=';

function catLogo() {
  // Original face grid and palette from the supplied Squat-Capture.html.
  const rows = ['..##............##..','..#B#..........#B#..','..#BP#........#PB#..','..#BPP########PPB#..','..#BBBBBBBBBBBBBB#..','.#BBBBBBBBBBBBBBBB#.','.#BBBBBBBBBBBBBBBB#.','#BBBBYYBBBBBBYYBBBB#','#BBBBYYBBBBBBYYBBBB#','#BppBBBBBBBBBBBBppB#','#BBBBBBB#BB#BBBBBBB#','.#BBBBBBBwwBBBBBBB#.','..#BBBBBBBBBBBBBB#..','...##############...'];
  const palette = {'#':'#111016', B:'#25242e', P:'#b6a0ff', Y:'#ffca73', p:'#ff9daf', w:'#fff3cc'};
  const pixels = rows.flatMap((row, y) => Array.from(row, (pixel, x) => palette[pixel]
    ? `<rect x="${x + 2}" y="${y + 5}" width="1" height="1" fill="${palette[pixel]}"/>` : '')).join('');
  return `<svg class="brand-mascot" viewBox="0 0 24 24" shape-rendering="crispEdges" aria-hidden="true"><rect width="24" height="24" fill="#b6a0ff"/>${pixels}</svg>`;
}
export function arrangeConsole(){
const queueCard=document.createElement('section');queueCard.className='card';queueCard.innerHTML='<h2>Challenge queue</h2><div id="queueItems"></div><div class="actions"><button class="btn btn-primary" id="queueStart">Start / resume queue</button><button class="btn btn-ghost" id="queuePause">Pause · Webcam</button></div><p id="queueMessage" class="hint" role="status"></p>';
// Keep existing controls and event IDs when composing the live console.
function compose(){
  const layout=document.querySelector('.layout'), left=layout.querySelector('.stack'), side=layout.querySelector('.side');
  const progress=$('owed').closest('section'), camera=$('cameraControlStatus').closest('section');
  const account=$('login').closest('section'), health=$('healthRows').closest('section');
  const league=$('riotEnabled').closest('details.card'), test=$('ruleTest').closest('details.card');
  const activity=$('activityRows').closest('details.card'), stream=$('overlayUrl').closest('section');
  const live=document.createElement('section');live.className='card live-console';live.id='liveConsole';live.setAttribute('aria-labelledby','liveTitle');
  live.innerHTML='<div class="live-heading"><h2 id="liveTitle">Live challenge</h2><span id="liveState" class="live-state" role="status">Checking camera…</span></div><div id="liveTotals"></div><div class="live-actions" id="liveActions"></div><div class="queue-progress"><progress id="challengeProgress" value="0" max="1" aria-label="Current challenge progress"></progress><span id="challengeProgressText">No active challenge</span></div><div class="live-bottom"><div id="liveQueue"><h3>Challenge queue <span id="queueCount" class="badge">0 waiting</span></h3></div><div id="liveCamera"><h3>Camera</h3><p id="cameraSummary" class="hint">Checking camera…</p></div></div>';
  document.querySelector('.topbar').after(live);
  $('liveTotals').append(progress.querySelector('.stat-grid'));
  $('liveActions').append(queueCard.querySelector('#queueStart'),queueCard.querySelector('#queuePause'));
  const cameraLink=camera.querySelector('a');cameraLink.className='btn btn-ghost';cameraLink.textContent='Open camera ↗';$('liveActions').append(cameraLink);
  $('queueStart').textContent='Start challenge';$('queuePause').textContent='Pause challenge';
  $('liveQueue').append(queueCard.querySelector('#queueMessage'));
  const queueDetails=document.createElement('details');queueDetails.innerHTML='<summary>View queue <span class="chevron" aria-hidden="true"></span></summary>';
  queueDetails.append(queueCard.querySelector('#queueItems'));$('liveQueue').append(queueDetails);
  const cameraDetails=document.createElement('section');cameraDetails.className='card camera-help-card';cameraDetails.id='cameraSettings';cameraDetails.tabIndex=-1;
  cameraDetails.innerHTML='<h2>Camera settings</h2>';
  cameraDetails.append($('cameraControlStatus'),camera.querySelector('.hint'));
  const cameraSettingsLink=document.createElement('button');cameraSettingsLink.className='btn btn-text';cameraSettingsLink.textContent='Camera settings';
  cameraSettingsLink.onclick=()=>jumpTo(cameraDetails);$('liveCamera').append(cameraSettingsLink);
  live.append(progress.querySelector('.counter-edit'));progress.remove();camera.remove();
  const guide=$('setupGuide');guide.classList.add('setup-strip');guide.querySelector('h2').id='setupTitle';
  const guideHint=document.createElement('span');guideHint.className='hint';guideHint.id='setupSummary';guide.querySelector('.chevron').before(guideHint);
  $('setupConnect').textContent='Manage Twitch account';$('setupLater').textContent='Skip setup for now';$('setupFinish').className='btn btn-secondary';
  const advanced=document.createElement('section');advanced.className='advanced settings-workspace';advanced.id='advancedSettings';
  advanced.setAttribute('aria-label','Settings');
  advanced.innerHTML='<div class="advanced-body"></div>';
  advanced.querySelector('.advanced-body').append(cameraDetails);
  layout.after(advanced);advanced.querySelector('.advanced-body').append(account,health,league,test);
  account.querySelector('h2').textContent='Twitch account';$('login').className='btn btn-secondary';health.querySelector('.hint').textContent='Login and event listening are checked separately. Reconnect in Twitch account if permissions are missing.';$('healthRows').className='health-list';
  account.id='twitchAccountCard';
  test.id='ruleTestCard';test.open=true;
  health.querySelector('.hint').hidden=true;
  const healthHeading=health.querySelector('.card-head');healthHeading.append($('healthRefresh'));
  $('healthRefresh').textContent='Refresh';
  const headerActions=document.createElement('div');headerActions.className='header-actions';document.querySelector('.topbar').append(headerActions);headerActions.append($('connectionPill'));
  $('connection').textContent='';$('connection').setAttribute('role','status');$('saveReward').className='btn btn-secondary';
  stream.querySelector('h2').textContent='Camera & OBS';stream.querySelector('a[href="/squat-popup"]').remove();
  stream.querySelector('.quick-links').firstElementChild.querySelector('.link-label').lastChild.textContent=' Open counter overlay';
  const privacy=document.querySelector('.privacy');stream.append(privacy);
  side.prepend(stream);activity.open=true;side.append(activity);
  $('ruleTest').querySelector('button[type="submit"]').className='btn btn-secondary';
}
compose();
arrangeWorkspace();

}

// Move existing controls, not copies: IDs, handlers and polling remain intact.
function arrangeWorkspace() {
  const shell = document.querySelector('.shell');
  const layout = document.querySelector('.layout');
  const workspace = document.createElement('div');
  workspace.className = 'workspace';
  const nav = document.createElement('nav');
  nav.className = 'sidebar';
  nav.setAttribute('aria-label', 'Console sections');
  nav.innerHTML = `<a class="sidebar-brand" href="#liveConsole" aria-label="Squat Capture home">${catLogo()}<span>Squat Capture</span></a>`;
  const destinations = [
    ['Live control', 'i-activity', 'liveConsole'], ['Setup', 'i-check', 'setupGuide'],
    ['Rewards', 'i-gift', 'reward'], ['Integrations', 'i-game', 'supportCard'],
    ['Activity', 'i-clock', 'activityRows'],
  ];
  for (const [label, icon, target] of destinations) {
    const button = document.createElement('button');
    button.className = 'nav-item'; button.title = label;
    button.setAttribute('aria-label', label);
    button.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#'+icon+'"/></svg><span>'+label+'</span>';
    button.dataset.destination = target;
    nav.append(button);
  }
  nav.querySelector('.nav-item').setAttribute('aria-current', 'location');
  const topbar = shell.querySelector('.topbar');
  const brand = nav.querySelector('.sidebar-brand');
  const actions = topbar.querySelector('.header-actions');
  topbar.classList.add('console-topbar');
  topbar.replaceChildren(brand, nav, actions);
  workspace.append(...shell.children);
  shell.append(topbar, workspace);
  const heading = document.createElement('div'); heading.className = 'workspace-heading';
  heading.innerHTML = '<div><h1>Live control</h1><span id="streamIndicator" class="hint"></span></div>';
  const focus = document.createElement('button');
  focus.id = 'focusMode'; focus.className = 'btn btn-text';
  focus.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/></svg><span>Focus mode</span>';
  focus.setAttribute('aria-pressed', 'false');
  heading.append(focus);
  workspace.prepend(heading);

  const readiness = document.createElement('section');
  readiness.id = 'setupReadiness'; readiness.className = 'card readiness';
  readiness.setAttribute('aria-labelledby', 'readinessTitle');
  readiness.innerHTML = '<div class="readiness-heading"><div><h2 id="readinessTitle">Setup readiness</h2><p class="hint" id="readinessSummary">Checking your setup…</p></div><button class="btn btn-secondary" id="continueSetup">Continue setup</button></div><div class="readiness-steps">'+
    ['Twitch','Triggers','Camera','OBS'].map((label, index) => '<div class="readiness-step" id="readinessStep'+index+'"><span class="step-number" aria-hidden="true">'+(index+1)+'</span><div><strong>'+label+'</strong><p class="hint">Checking…</p></div></div>').join('')+'</div>';
  heading.after(readiness);
  $('continueSetup').onclick = () => { $('setupGuide').open = true; jumpTo($('setupGuide')); };
  layout.className = 'layout dashboard-grid';
  const main = layout.querySelector('.stack'); const side = layout.querySelector('.side');
  main.classList.add('main-column'); side.classList.add('tool-column');
  const live = $('liveConsole');
  const activity = $('activityRows').closest('details.card');
  activity.id = 'recentActivity';
  main.prepend(live, activity);
  const reward = $('reward').closest('section'); reward.id = 'rewardCard';
  const health = $('healthRows').closest('section'); health.id = 'healthCard';
  const stream = $('overlayUrl').closest('section'); stream.id = 'obsCard';
  stream.querySelector('h2').textContent = 'OBS overlay';
  const camera = document.createElement('section'); camera.className = 'card camera-card'; camera.id = 'cameraCard';
  camera.innerHTML = '<div class="card-head"><h2>Camera</h2><select class="control" id="cameraModeSelect" aria-label="Camera mode"><option value="webcam">Webcam</option><option value="capture">Free capture</option></select></div>';
  side.prepend(camera);
  camera.append($('liveState'), $('liveCamera'));
  $('liveCamera').querySelector('h3').remove();
  const openCamera = $('liveActions').querySelector('a'); openCamera.className = 'btn btn-secondary camera-open';
  const viewfinder = document.createElement('div'); viewfinder.className = 'camera-viewfinder';
  viewfinder.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-camera"/></svg>';
  viewfinder.append($('liveState'), openCamera);
  camera.querySelector('.card-head').after(viewfinder);
  $('cameraSummary').classList.add('camera-placeholder');
  side.replaceChildren(camera, reward, stream, health);
  const queue = $('liveQueue'); queue.className = 'queue-sidebar';
  queue.querySelector('h3').innerHTML = 'Up next <span id="queueCount" class="badge" hidden></span>';
  const addSet = document.createElement('button'); addSet.className = 'btn btn-text';
  addSet.id = 'queueAdd'; addSet.textContent = '+ Add set';
  queue.querySelector('h3').append(addSet);
  const list = $('queueItems'); queue.querySelector('details').replaceWith(list);
  camera.after(queue);
  const challengeBody = document.createElement('div'); challengeBody.className = 'challenge-body';
  const challengeMain = document.createElement('div'); challengeMain.className = 'challenge-main';
  challengeMain.innerHTML = '<div class="current-set"><div id="setScore" aria-label="No current set"><strong id="setDone">—</strong><span id="setSeparator" aria-hidden="true" hidden>/</span><span id="setTarget"></span></div><span class="live-mascot" aria-hidden="true"><img class="cat-original" src="/static/control/squat-cat-original.svg" alt="" hidden><img class="cat-sprite" src="/static/control/squat-cat.png" alt="" hidden></span></div>';
  const original = challengeMain.querySelector('.cat-original');
  const sprite = challengeMain.querySelector('.cat-sprite');
  const showOriginal = () => {
    if (original.naturalWidth && !sprite.dataset.frame) { original.hidden = false; sprite.hidden = true; }
  };
  sprite.addEventListener('load', () => { if (!original.naturalWidth) sprite.hidden = false; });
  const recoverSprite = () => { sprite.src = catSpriteFallback; };
  sprite.addEventListener('error', recoverSprite, {once:true});
  if (sprite.complete && !sprite.naturalWidth) recoverSprite();
  else if (sprite.complete && !original.naturalWidth) sprite.hidden = false;
  original.addEventListener('load', showOriginal);
  if (original.complete) showOriginal();
  challengeMain.append(live.querySelector('.queue-progress'), $('liveActions'));
  challengeMain.append($('queueMessage'));
  challengeBody.append(challengeMain);
  live.querySelector('.live-bottom').remove();
  live.querySelector('.live-heading').after(challengeBody);
  live.querySelector('h2').textContent = 'Current set';
  const queueState = document.createElement('span'); queueState.id = 'queueState'; queueState.className = 'badge';
  queueState.setAttribute('role','status');
  queueState.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16l13-8z"/></svg><span>Checking queue</span>';
  live.querySelector('.live-heading').append(queueState);
  $('liveActions').insertAdjacentHTML('beforeend', `
    <span class="rep-control" data-tooltip="Undo one rep if the camera overcounted"><button class="btn btn-secondary" id="repMinus" aria-label="Undo one rep" disabled>−1</button></span>
    <span class="rep-control" data-tooltip="Add one rep manually"><button class="btn btn-secondary" id="repPlus" aria-label="Add one rep" disabled>+1</button></span>`);
  $('queueStart').innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16l13-8z"/></svg><span>Start set</span>';
  $('queuePause').innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h4v16H6z M14 4h4v16h-4z"/></svg><span>Pause set</span>';
  $('queueStart').disabled = true;
  $('queuePause').hidden = true;
  const totals = $('liveTotals');
  totals.querySelector('.stat-grid').insertAdjacentHTML('beforeend', '<div class="stat"><span>Added</span><strong id="sessionAdded">—</strong></div><div class="stat"><span>Last stream</span><strong id="lastStream">—</strong></div>');
  const support = document.createElement('section');
  support.id = 'sessionSupport'; support.className = 'stream-support-section';
  support.innerHTML = '<div class="support-section-header"><h3>Stream supporters</h3><p id="supportSummary" class="hint"></p></div><p id="sessionSupportEmpty" class="hint">Waiting for stream data…</p><ul id="sessionSupportRows" class="stream-support-rows" aria-label="Support by viewer"></ul><button type="button" class="btn btn-text support-view-all" id="supportViewAll" aria-expanded="false" aria-controls="sessionSupportRows" hidden>View all</button>';
  totals.append(live.querySelector('.counter-edit'));
  const editTotals = totals.querySelector('.counter-edit');
  $('owed').insertAdjacentHTML('afterend', '<button class="btn btn-text edit-owed" aria-label="Adjust totals" aria-expanded="false" aria-controls="counterEditor"><svg class="icon" aria-hidden="true"><use href="#i-edit"/></svg></button>');
  editTotals.id = 'counterEditor';
  editTotals.querySelector('summary').hidden = true;
  editTotals.hidden = true;
  totals.querySelector('.edit-owed').onclick = event => {
    editTotals.hidden = !editTotals.hidden;
    editTotals.open = !editTotals.hidden;
    event.currentTarget.setAttribute('aria-expanded', String(editTotals.open));
    if (editTotals.open) $('owedInput').focus();
  };
  const shortcuts = document.createElement('p');
  shortcuts.className = 'live-shortcuts hint';
  shortcuts.innerHTML = '<kbd>Space</kbd> Start / pause <kbd>←</kbd> <kbd>→</kbd> Adjust reps <kbd>F</kbd> Focus';
  const guide = $('setupGuide'); guide.style.marginBottom = ''; guide.open = false;
  const advanced = $('advancedSettings');
  advanced.querySelector('.advanced-body').prepend($('supportCard'));
  layout.after(totals, support, shortcuts, guide, advanced);
  installWorkspaceNavigation({nav, brand, workspace, heading, layout, main, side, guide, advanced, readiness});
}

function installWorkspaceNavigation({nav, brand, workspace, heading, layout, main, side, guide, advanced, readiness}) {
  const integrations = document.createElement('section');
  integrations.className = 'integration-page stack';
  integrations.append($('supportCard'), $('riotEnabled').closest('details.card'));
  advanced.before(integrations);
  advanced.querySelector('.advanced-body').append($('healthCard'), $('ruleTestCard'));
  const limits = document.createElement('section');
  limits.className = 'card camera-help-card';
  limits.innerHTML = '<h2>Stream challenge limit</h2><form id="streamChallengeLimitForm"><label for="streamChallengeLimit">Channel Points challenge reps per stream</label><input id="streamChallengeLimit" class="control" type="number" min="0" max="100000" step="1" value="0" required><p class="hint">0 means unlimited. Extra redemptions count toward the viewer’s Channel Points history only.</p><button class="btn btn-primary" disabled>Save challenge limit</button><p class="hint" role="status"></p></form>';
  advanced.querySelector('.advanced-body').append(limits);
  const pages = {
    live: ['Squat challenge', ''],
    setup: ['Setup', 'Check Twitch, triggers, camera framing and your OBS overlay.'],
    rewards: ['Rewards', 'Choose which Channel Points reward adds a challenge to your queue.'],
    integrations: ['Integrations', 'Configure subscriptions, donations and optional League checks.'],
    activity: ['Activity', 'Review completed reps, counter changes and received events.'],
    settings: ['Settings', 'Manage your Twitch account, connection health and safe rule tests.'],
  };
  const sections = new Map([
    [$('liveConsole'), ['live']], [$('liveTotals'), ['live']], [$('cameraCard'), ['live']], [$('liveQueue'), ['live']], [$('sessionSupport'), ['live']],
    [readiness, ['live', 'setup']], [guide, ['setup']], [$('obsCard'), ['setup']],
    [$('rewardCard'), ['rewards']], [integrations, ['integrations']],
    [$('recentActivity'), ['activity']], [advanced, ['settings']],
  ]);
  const destinations = {liveConsole:'live',setupGuide:'setup',reward:'rewards',supportCard:'integrations',activityRows:'activity'};
  const title = heading.querySelector('h1'); title.tabIndex = -1;
  title.id = 'workspaceTitle';
  const mobile = document.createElement('select');
  mobile.className = 'control mobile-navigation'; mobile.setAttribute('aria-label', 'Console section');
  for (const [key, [label]] of Object.entries(pages)) {
    const option = document.createElement('option'); option.value = key; option.textContent = label; mobile.append(option);
  }
  heading.before(mobile);
  const returnBar=document.createElement('div');returnBar.className='workspace-return';returnBar.hidden=true;
  const back=document.createElement('button');back.type='button';back.className='btn btn-secondary';
  back.id='backToSettings';back.textContent='← Back to Settings';returnBar.append(back);heading.before(returnBar);
  let current = 'live';
  function showPage(key) {
    if (!pages[key]) return;
    current = key;
    if (key !== 'live') {
      $('focusMode').setAttribute('aria-pressed', 'false');
      $('focusMode').querySelector('span').textContent = 'Focus mode';
      delete workspace.dataset.focus;
    }
    workspace.dataset.page = key;
    const [label, description] = pages[key];
    title.textContent = label;
    document.title = label + ' · Squat Capture';
    for (const [element, views] of sections) element.hidden = !views.includes(key);
    main.hidden = ![...main.children].some(element => !element.hidden);
    side.hidden = ![...side.children].some(element => !element.hidden);
    layout.hidden = main.hidden && side.hidden;
    if (key === 'setup') guide.open = true;
    if (key === 'activity') $('recentActivity').open = true;
    if (key === 'integrations') $('supportCard').open = true;
    for (const button of nav.querySelectorAll('.nav-item')) {
      if (destinations[button.dataset.destination] === key) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
    mobile.value = key;
  }
  window.history.scrollRestoration='manual';
  const navigation=createWorkspaceHistory(window.history,{
    validPage:key=>Object.hasOwn(pages,key),
    snapshot:()=>({page:current,scrollY:window.scrollY,focusId:document.activeElement?.id,
      connectionTarget:document.activeElement?.closest?.('.connection-row')?.dataset.target}),
    render:(view,restore)=>{
      showPage(view.page);
      const returning=!!view.returnToSettings && view.page!=='settings';
      returnBar.hidden=!returning;workspace.dataset.returnSettings=String(returning);
      if (!restore) return;
      requestAnimationFrame(()=>{
        const link=[...$('healthRows').querySelectorAll('.connection-row')].find(row=>row.dataset.target===view.connectionTarget);
        const target=link || (view.focusId && $(view.focusId)) || title;
        for(let parent=target.parentElement;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;
        if(returning){const connection=target.querySelector?.('.support-connection');if(connection)connection.open=true;}
        target.focus({preventScroll:true});
        window.scrollTo({top:Number.isFinite(view.scrollY)?view.scrollY:0,behavior:'instant'});
      });
    }
  });
  back.onclick=()=>navigation.back();
  window.addEventListener('popstate',event=>navigation.restore(event.state));
  function navigate(key) {
    if (document.body.dataset.authView !== 'dashboard' && key !== 'settings') {
      mobile.value = current;
      jumpTo($('login'));
      return;
    }
    if (navigation.go(key)) {
      window.scrollTo({top:0, behavior:'instant'});
      title.focus({preventScroll:true});
    }
  }
  for (const button of nav.querySelectorAll('.nav-item')) button.onclick = () => navigate(destinations[button.dataset.destination]);
  mobile.onchange = () => navigate(mobile.value);
  brand.onclick = event => { event.preventDefault(); navigate('live'); };
  revealWorkspace = (element, options) => {
    for (const [section, views] of sections) {
      if (section.contains(element) && !views.includes(current)) { navigation.go(views[0], {...options,focusId:element.id}); break; }
    }
  };
  navigation.restore(window.history.state);
}

export function renderSetupReadiness(steps) {
  const count = steps.filter(Boolean).length;
  $('setupReadiness').dataset.complete = String(count === 4);
  $('readinessTitle').textContent = count === 4 ? 'Setup complete' : 'Setup · '+count+' of 4';
  $('readinessSummary').textContent = count === 4 ? 'Triggers listening · Camera and OBS checks saved' : (4-count)+' checks remaining';
  $('readinessSummary').hidden = count === 4;
  $('continueSetup').textContent = count === 4 ? 'Manage setup' : 'Continue setup';
  const labels = [['Connected','Connect Twitch'], ['Listening','Choose / check triggers'], ['Framing confirmed','Check framing'], ['Overlay confirmed','Add overlay']];
  steps.forEach((done, i) => {
    const element = $('readinessStep'+i); element.dataset.complete = String(done);
    element.querySelector('.step-number').textContent = done ? '✓' : String(i+1);
    element.querySelector('.hint').textContent = labels[i][done ? 0 : 1];
  });
}
