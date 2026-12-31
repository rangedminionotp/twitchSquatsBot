// Keep capture time on the rep, even if an earlier request is still in flight.
export function progressPayload(run, elapsedBase, started, now) {
  return {run_id:run.id, sequence:run.seq + 1, count:run.accepted + 1, elapsed_ms:Math.round(elapsedBase + now - started)};
}

export function runTarget(run, community) {
  if (run) return run.target;
  if (community?.run_target == null) return '—';
  return Math.min(community.run_target, community.remaining_today ?? Infinity);
}

export function createProgressQueue() {
  const queue = [];
  let sending = false, storage, prefix, warning;
  const key = item => prefix + item.run_id + ':' + item.sequence;
  const unavailable = () => { warning = 'Browser storage unavailable. Keep this page open until reps are confirmed.'; };

  function restore(scope, run, medium) {
    if (sending) return;
    if (!scope) {
      storage = null;
      queue.length = 0;
      return;
    }
    prefix = 'exerfries.viewer.progress.v1:' + scope + ':';
    storage = null;
    queue.length = 0;
    warning = '';
    try {
      storage = medium ?? globalThis.localStorage;
      // Snapshot keys before deleting acknowledged items. Each write covers just one rep.
      const keys = Array.from({length:storage.length}, (_,i) => storage.key(i));
      const pending = [];
      for (const name of keys) {
        if (!name?.startsWith(prefix)) continue;
        if (run?.status !== 'active' || !run.calibrated || !name.startsWith(prefix + run.id + ':')) {
          storage.removeItem(name);
          continue;
        }
        let item;
        try { item = JSON.parse(storage.getItem(name)); } catch { /* discard invalid records */ }
        if (item?.run_id !== run.id || name !== key(item) ||
            ![item.sequence,item.count,item.elapsed_ms].every(Number.isSafeInteger)) {
          warning = 'An invalid pending rep was discarded.';
          storage.removeItem(name);
        } else if (item.sequence <= run.seq) storage.removeItem(name);
        else pending.push(item);
      }
      let seq = run?.seq, accepted = run?.accepted, elapsed = run?.elapsed_ms;
      for (const item of pending.sort((a,b) => a.sequence-b.sequence)) {
        const {run_id,sequence,count,elapsed_ms} = item;
        if (sequence !== seq+1 || count !== accepted+1 || count > run.target || elapsed_ms <= elapsed) {
          storage.removeItem(key(item));
          warning = 'Pending reps did not match this run. Check your confirmed count.';
          continue;
        }
        const payload = {run_id,sequence,count,elapsed_ms};
        if (typeof item.invite_id === 'string' && item.invite_id.length && item.invite_id.length<=80)
          payload.invite_id = item.invite_id;
        queue.push(Object.freeze(payload));
        seq = sequence; accepted = count; elapsed = elapsed_ms;
      }
    } catch { unavailable(); }
  }
  function forget(item) {
    try { storage?.removeItem(key(item)); } catch { unavailable(); }
  }
  return {
    restore,
    clear() { queue.forEach(forget); queue.length = 0; },
    get warning() { return warning; },
    get count() { return queue.at(-1)?.count ?? null; },
    enqueue(run, base, start, now, inviteId) {
      const last = queue.at(-1);
      if (!run || run.status === 'completed' || (last && last.run_id !== run.id)) return false;
      const cursor = last ? {...run, seq:last.sequence, accepted:last.count} : run;
      if (cursor.accepted >= run.target) return false;
      const item = progressPayload(cursor, base, start, now);
      // Bind at capture time, never when replaying an old queue into a new challenge.
      if (inviteId) item.invite_id = inviteId;
      Object.freeze(item);
      try { storage?.setItem(key(item), JSON.stringify(item)); } catch { unavailable(); }
      queue.push(item);
      return true;
    },
    async drain(post, accept) {
      if (sending) return;
      sending = true;
      try {
        while (queue.length) {
          // Transport errors retain the original payload, including its challenge binding.
          const payload = queue[0];
          let data;
          try { data = await post(payload); }
          catch (error) {
            // A permanent validation failure must not lock the viewer into an endless replay.
            if (error.status === 400 || (error.status === 409 && error.code !== 'retry_progress')) {
              queue.forEach(forget);
              queue.length = 0;
            }
            throw error;
          }
          const run = data.run;
          if (run?.id !== payload.run_id || run.seq !== payload.sequence || run.accepted !== payload.count)
            throw Error('Progress confirmation did not match this run.');
          forget(payload);
          queue.shift();
          if (run.status === 'completed') queue.length = 0;
          accept(data);
        }
      } finally { sending = false; }
    },
  };
}
