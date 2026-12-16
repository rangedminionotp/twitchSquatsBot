export const pageSize = 25;

export function pageOffset(params) {
  const value = params.get('page');
  if (!/^[1-9]\d*$/.test(value)) return 0;
  const offset = (Number(value) - 1) * pageSize;
  return Number.isSafeInteger(offset) ? offset : 0;
}

// Keep a seven-slot window with the first and last pages always reachable.
export function pageNumbers(current, last) {
  if (last <= 7) return Array.from({length:last}, (_,i)=>i+1);
  if (current <= 4) return [1,2,3,4,5,null,last];
  if (current >= last-3) return [1,null,last-4,last-3,last-2,last-1,last];
  return [1,null,current-1,current,current+1,null,last];
}
