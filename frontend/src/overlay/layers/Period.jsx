import {useOverlayRotation} from '../useOverlayRotation.js';

export function Period({p,read,names}) {
  const keys=p.rotate?['today','week','month']:['today'];
  const key=keys[useOverlayRotation(keys.length)];
  return <div>{names[key]} <strong>{read(key)??'—'}</strong></div>;
}
