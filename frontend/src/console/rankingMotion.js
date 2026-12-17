// Snapshots only span consecutive reads of the same period, search and page.
// A new arrival from another page has no known previous score.
export function measureRanking(list, page, metric) {
  const rows = list.querySelectorAll('ol > li');
  return {
    complete: page.summary.supporters===page.leaders.length,
    total: page.summary.squats,
    entries: new Map(page.leaders.map((person,i)=>[person.key, {
      top: rows[i].offsetTop, score: person[metric], row: rows[i],
    }])),
  };
}

export function moveRanking(previous, current, feeders) {
  const changes = new Map();
  const moves = [];
  if (current.total<=previous.total) return changes;
  // A server restart rotates the public row keys. Rebaseline without announcing old scores.
  if (previous.entries.size && ![...current.entries.keys()].some(key=>previous.entries.has(key))) return changes;
  for (const [key, item] of current.entries) {
    const old = previous.entries.get(key);
    if (!old) {
      // Do not invent an increment for someone arriving from a different page.
      if (previous.complete && item.score<=current.total-previous.total) {
        changes.set(key,item.score);
        moves.push({row:item.row, dy:0, highlight:true});
      }
      continue;
    }
    const delta = item.score - old.score;
    if (delta>0) changes.set(key,delta);
    moves.push({row:item.row, dy:old.top-item.top, highlight:delta>0});
  }
  if (changes.size && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    for (const {row,dy,highlight} of moves) {
      if (!dy && !highlight) continue;
      const tone = highlight ? (feeders?'#604328':'#493564') : 'var(--panel)';
      const start = 'translateY('+dy+'px)';
      row.animate([
        {transform:start,backgroundColor:'var(--panel)'},
        {offset:.24,transform:start,backgroundColor:tone,easing:'cubic-bezier(.25,.85,.33,1)'},
        {offset:.65,transform:'translateY(0)',backgroundColor:tone},
        {transform:'translateY(0)',backgroundColor:'var(--panel)'},
      ],{duration:1460});
    }
  }
  return changes;
}
