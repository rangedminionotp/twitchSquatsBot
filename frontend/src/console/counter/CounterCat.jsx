import {mascot} from '../../../../static/cloud/mascot.js';

export function CounterCat({state}) {
  const clip = mascot.counter[state];
  return <picture className="counter-cat" aria-hidden="true">
    <source media="(prefers-reduced-motion: reduce)" srcSet={clip.still}/>
    <img key={state} src={clip.src} width="384" height="256" alt=""/>
  </picture>;
}
