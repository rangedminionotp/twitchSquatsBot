// Use the server's clock for both timestamps. A failed Twitch poll isn't an end.
export function recentRecap(stream) {
  const {state,stream_id,checked,ended} = stream ?? {};
  const age = checked - ended;
  return state==='offline' && stream_id && ended && age>=0 && age<=15*60 ? stream_id : null;
}

// Only a stream ID is stored, never the private report or supporter names.
export function recapSeen(account, id) {
  try { return localStorage.getItem('exerfries:recap:'+account)===id; }
  catch { return false; }
}

export function markRecapSeen(account, id) {
  try { localStorage.setItem('exerfries:recap:'+account,id); }
  catch { /* Private browsing can disable persistent storage. */ }
}

export function matchesRecap(report, id, ended) {
  return report?.id===id && report.ended===ended && report.started<ended;
}
