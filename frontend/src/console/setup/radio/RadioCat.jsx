import {mascot} from '../../../../../static/cloud/mascot.js';

export function RadioCat({waiting, connected}) {
  const radio = mascot.radio;
  const still = connected ? radio.connected : waiting ? radio.signal : radio.still;
  return <picture aria-hidden="true">
    <source media="(prefers-reduced-motion: reduce)" srcSet={still}/>
    <img className={connected ? 'guide-signal' : undefined} alt="" width="144" height="104"
      src={connected ? radio.connect : waiting ? radio.signal : radio.idle}/>
  </picture>;
}
