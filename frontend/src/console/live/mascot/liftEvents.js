// One poll can cover several reps, including the last rep of an automatic set.
export function liftEvents(previous, current) {
  if (!previous || !Number.isSafeInteger(current.reps) || !Number.isSafeInteger(previous.reps)) return [];
  const delta = current.reps - previous.reps;
  if (delta <= 0) return [];
  const completed = current.completed != null && current.completed !== previous.completed;
  // Don't play minutes of old reps after reconnecting.
  const events = Array(delta > 10 ? 1 : delta).fill('rep');
  if (completed) events.push('complete');
  return events;
}
