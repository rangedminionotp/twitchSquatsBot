export function stamp(seconds, timeZone) {
  return new Date(seconds*1000).toLocaleString('en-US', {
    timeZone, dateStyle:'medium', timeStyle:'medium',
  });
}
