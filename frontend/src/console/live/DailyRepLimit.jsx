import {useEffect, useState} from 'react';
import copy from '../../resourceProvider/console/DailyRepLimit.js';
import {dailyTimeZoneLabel} from '../cloud/cloudConsoleData.js';
import {dailyLimitAnchor} from '../../shared/navigation/navigation.js';
import {EditPencil} from '../shared/EditPencil.jsx';

export function DailyRepLimit({daily, busy, onSave, error}) {
  const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const [limit, setLimit] = useState(String(daily.limit));
  const [timezone, setTimezone] = useState(daily.timezone || localZone);
  const [saved, setSaved] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [editingZone, setEditingZone] = useState(false);
  const [unlimited, setUnlimited] = useState(daily.limit === 0);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    setLimit(String(daily.limit));
    setUnlimited(daily.limit === 0);
  }, [daily.limit]);
  const count = daily.limit ? copy.limitedStatus(daily.completed, daily.limit) : copy.completedStatus(daily.completed);

  async function save(event) {
    event.preventDefault();
    setSaveFailed(false);
    const result = await onSave({limit:unlimited ? 0 : Number(limit), timezone:editingZone ? timezone.trim() : daily.timezone || localZone});
    setSaved(Boolean(result));
    setSaveFailed(!result);
  }

  return <div className="daily-limit-inline" id={dailyLimitAnchor.slice(1)}>
    <div className="daily-limit-summary">
      <button type="button" className="edit-daily-limit" aria-label={`${count}, ${copy.editButton}`}
        aria-expanded={editing} aria-controls="daily-limit-form" onClick={() => setEditing(value => !value)}>
        <strong>{daily.completed}{daily.limit > 0 && <span> / {daily.limit}</span>} <EditPencil/></strong>
        <span>{copy.today}{!daily.limit && ` · ${copy.noLimit}`}</span>
      </button>
    </div>
    {daily.remaining === 0 && <p className="hint" role="status">{copy.reachedStatus}</p>}
    <form id="daily-limit-form" hidden={!editing} onSubmit={save} className="stack daily-limit-form">
      <div className="url-row daily-limit-inputs">
        <label className="field">{copy.limitLabel}
          <input className="control" type="number" min="1" max="100000" step="1" disabled={unlimited} required value={unlimited ? '' : limit}
            onChange={event => { setSaved(false); setLimit(event.target.value); }}/>
        </label>
        <label className="daily-limit-unlimited"><input type="checkbox" checked={unlimited}
          onChange={event => { setSaved(false); setUnlimited(event.target.checked); if (limit === '0') setLimit(''); }}/>{copy.noLimit}</label>
        <button className="btn btn-primary" disabled={busy}>{copy.saveButton}</button>
      </div>
      <div className="url-row daily-limit-zone">
        <span className="hint">{copy.resetStatus(dailyTimeZoneLabel(daily.timezone))}</span>
        <button className="btn btn-text" type="button" aria-expanded={editingZone} onClick={() => setEditingZone(value => !value)}>{copy.changeZone}</button>
      </div>
      {editingZone && <div className="url-row daily-limit-inputs">
        <label className="field">{copy.timezoneLabel}
          <input className="control" type="text" maxLength={100} required value={timezone}
            onChange={event => { setSaved(false); setTimezone(event.target.value); }}/>
        </label>
        <button className="btn btn-secondary" type="button" onClick={() => { setSaved(false); setTimezone(localZone); }}>{copy.timezoneButton}</button>
      </div>}
      {saved && <p role="status">{copy.savedStatus}</p>}
      {saveFailed && error && <p role="status">{error}</p>}
    </form>
  </div>;
}
