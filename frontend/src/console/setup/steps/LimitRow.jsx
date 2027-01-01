import {useId, useRef, useState} from 'react';
import {setupRows as rows} from '../setupProgress.js';
import {EditPencil} from '../../shared/EditPencil.jsx';
import {RowLabel} from './RowLabel.jsx';

export function LimitRow({daily, busy, onSave, error, editing, onToggle, onClose}) {
  const [failed,setFailed] = useState(false);
  const hint = useId();
  const button = useRef(null);
  function close() {
    onClose();
    setFailed(false);
    requestAnimationFrame(()=>button.current?.focus({preventScroll:true}));
  }
  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const limit = event.currentTarget.elements.namedItem('limit').valueAsNumber;
    const timezone = daily.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    setFailed(false);
    if (await onSave({limit,timezone})) close();
    else setFailed(true);
  }
  if (!editing) return <button type="button" className="setup-row" ref={button} onClick={onToggle} aria-expanded="false">
    <RowLabel>{rows.limit.label}</RowLabel>
    <span className="setup-row-action">{daily.limit ? daily.limit.toLocaleString('en-US') : 'No limit'}
      <EditPencil/>
    </span>
  </button>;
  return <form className="setup-limit-edit" onSubmit={save} onKeyDown={e=>{
    if (e.key === 'Escape' && !busy) close();
  }}>
    <RowLabel>{rows.limit.label}</RowLabel>
    <div className="setup-limit-fields">
      <small id={hint}>0 = no limit</small>
      <input className="control" name="limit" type="number" min="0" max="100000" step="1" required
        aria-label={rows.limit.label} aria-describedby={hint} autoFocus onFocus={e=>e.target.select()}
        defaultValue={daily.limit} disabled={busy}/>
      <button className="btn btn-primary" disabled={busy}>Save</button>
      <button type="button" className="btn btn-text" disabled={busy} onClick={close}>Cancel</button>
    </div>
    {failed && <span role="alert">{error || 'Could not save the daily limit. Please try again.'}</span>}
  </form>;
}
