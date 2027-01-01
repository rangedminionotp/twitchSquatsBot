import {Check} from 'lucide-react';
import copy from '../../resourceProvider/console/AutoCount.js';

export function SetupSteps({step, children}) {
  return <ol className="counter-steps">
    {copy.steps.map((title,i) => {
      const done = step > i+1;
      return <li key={title} aria-current={step === i+1 ? 'step' : undefined} className={done ? 'is-done' : ''}>
        <strong><span className="step-number" aria-hidden="true">{done ? <Check size={16}/> : i+1}</span>{title}</strong>
        {children[i]}
      </li>;
    })}
  </ol>;
}
