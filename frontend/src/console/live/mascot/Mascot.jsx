import {useMascot} from './useMascot.js';
import {mascot} from '../../../../../static/cloud/mascot.js';

export function Mascot({item, paused}) {
  const {still, sprite} = useMascot(item, paused);
  return <span className="live-mascot" aria-hidden="true"><img ref={still} className="cat-original" src={mascot.lifting} alt=""/><img ref={sprite} className="cat-sprite" src={mascot.tracking} alt="" hidden/></span>;
}
