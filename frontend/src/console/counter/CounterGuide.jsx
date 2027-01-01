import {useRef} from 'react';
import {BookOpen, X} from 'lucide-react';
import {CounterCat} from './CounterCat.jsx';
import copy from '../../resourceProvider/console/AutoCount.js';

export function CounterGuide({cat, installer}) {
  const dialog = useRef(null);
  const instructions = [installer ? copy.install : copy.extract, copy.connect, copy.count];
  return <>
    <button type="button" className="btn btn-text counter-guide-open" aria-haspopup="dialog"
      onClick={() => dialog.current.showModal()}>
      <BookOpen size={18} aria-hidden="true"/>{copy.guide}
    </button>
    <dialog ref={dialog} className="counter-guide" aria-labelledby="counter-guide-title">
      <header>
        <CounterCat state={cat}/>
        <h2 id="counter-guide-title" className="ef-heading">{copy.guide}</h2>
        <button type="button" className="btn btn-text" aria-label={copy.close} onClick={()=>dialog.current.close()}>
          <X size={20} aria-hidden="true"/>
        </button>
      </header>
      <ol>
        {copy.steps.map((label,i)=><li key={label}>
          <span className="step-number" aria-hidden="true">{i+1}</span>
          <div><strong>{label}</strong><p>{instructions[i]}</p></div>
        </li>)}
      </ol>
      <a href="/dashboard/settings/live-events?from=integrations">{copy.help}</a>
    </dialog>
  </>;
}
