import {CloudRewardMascot} from '../cloud/CloudRewardMascot.jsx';

export function Cat({p,cat}) {
  return <div style={{maxWidth:p.size,margin:'auto'}}><CloudRewardMascot {...cat} cat={p.cat}/></div>;
}
