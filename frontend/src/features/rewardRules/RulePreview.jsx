import {useEffect, useRef, useState} from 'react';
import {mascot, playSprite} from '../../../../static/cloud/mascot.js';
import {rulePreview} from '../../../../static/cloud/rewardMath.mjs';
import {invalidPreview, previewKinds} from './data.js';
import {copy} from './resources.js';

function PreviewCat({feeding}) {
  const cat = useRef(null);
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    let animation;
    function play() {
      animation?.cancel();
      animation = playSprite(cat.current, feeding ? mascot.fries : mascot.standby,
        {loop:true,reduced:media.matches});
    }
    play();
    media.addEventListener('change',play);
    return () => { animation?.cancel(); media.removeEventListener('change',play); };
  },[feeding]);
  return <div className="preview-cat" ref={cat} id="previewCat" aria-hidden="true"/>;
}

export function RulePreview({draft, names}) {
  const [selected,select] = useState('gift');
  const [samples,setSamples] = useState({gift:5, bits:1000});
  const options = previewKinds(draft);
  const kind = options.includes(selected) ? selected : options[0];
  const tip = draft.tips[kind];
  const quantity = samples[kind] ?? 1;
  const minimum = tip ? 0.01 : 1;
  const invalid = invalidPreview(kind,draft);
  const valid = !invalid && quantity >= minimum && quantity <= 1000000 && (tip || Number.isInteger(+quantity));
  const result = valid && rulePreview(kind,+quantity,draft.rules,draft.tips);
  const detail = invalid ? copy.previewInvalid : !valid ? copy.invalidQuantity : result.off ? copy.previewOff :
    result.limited ? (tip ? 'Tip limit applied' : copy.previewLimit) : result.bonus ? copy.previewBreakdown(result.base,result.bonus) : '';
  return <aside className="rule-preview ef-card" id="previewCard" aria-label={copy.previewTitle}>
    <div className="preview-heading"><h2 className="ef-heading">{copy.previewTitle}</h2><span>{copy.simulatedEvent}</span></div>
    <div className="preview-body">
      <PreviewCat feeding={kind === 'fries'}/>
      <output htmlFor="previewKind previewQuantity" aria-live="polite" aria-atomic="true">
        <strong id="previewTotal" data-negative={result.total < 0}>{valid ? copy.previewResult(result.total) : '—'}</strong>
        <span id="previewDetail">{detail}</span>
      </output>
      <div className="preview-controls">
        <label>{copy.viewerActionLabel}
          <select id="previewKind" value={kind} aria-label={copy.previewEvent} onChange={e=>select(e.target.value)}>
            {options.map(key=><option key={key} value={key}>{names[key] || copy.previewTip(key)}</option>)}
          </select>
        </label>
        <label><span>{copy.quantityLabel}{tip && ' ('+tip.currency+')'}</span>
          <input id="previewQuantity" type="number" min={minimum} max="1000000" step={tip?'any':1} required
            value={quantity} aria-label={copy.previewQuantity} onChange={e=>setSamples({...samples,[kind]:e.target.value})}/>
        </label>
      </div>
    </div>
    <p className="ef-caption preview-note">{copy.simulationNote}</p>
  </aside>;
}
