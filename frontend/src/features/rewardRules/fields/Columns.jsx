import {copy} from '../resources.js';

export function Columns() {
  return <div className="rule-columns" aria-hidden="true">
    <span>{copy.viewerActionLabel}</span><span>{copy.quantityLabel}</span>
    <span>{copy.squatsLabel}</span><span>{copy.activeLabel}</span>
  </div>;
}
