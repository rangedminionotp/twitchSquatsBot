import copy from '../../../resourceProvider/console/ConsoleView.js';
import {LiftCat} from '../mascot/LiftCat.jsx';
import {EditPencil} from '../../shared/EditPencil.jsx';
import {Mascot} from '../mascot/Mascot.jsx';
import {SetActions} from './SetActions.jsx';

export function CurrentSet({data, busy, error, cloud, cameraLink, cameraTest, shortcuts, controls}) {
  const {current, mode} = data;
  const {
    score, setGoal, readyTarget, remaining, autoStart, toggleAutoStart,
    canEdit, editingTarget, setEditingTarget, targetButton, saveTarget, closeEditor,
  } = controls;
  return <section className="card live-console" id="liveConsole" aria-labelledby="liveTitle">
    <header className="live-heading"><h2 id="liveTitle">{copy.setTitle}</h2><span id="queueState" className="badge" data-mode={mode} role="status">{mode}</span></header>
    <div className="current-set">
      <div id="setScore" data-digits={String(Math.max(score?.done ?? 0, score?.target ?? 0)).length} role="group" aria-label={score?.target != null ? copy.scoreLabel(score.done, score.target) : copy.noCurrentSet}>
        <strong id="setDone">{score?.done ?? copy.emptyValue}</strong>
        {score && <>
          <span id="setSeparator" aria-hidden="true">{copy.scoreSeparator}</span>
          {canEdit ? <button id="setTarget" type="button" ref={targetButton} title={copy.setTargetLabel}
            aria-label={copy.editTarget(score.target)} aria-expanded={editingTarget}
            onClick={()=>setEditingTarget(!editingTarget)}>
            {score.target}<EditPencil/>
          </button> : <span id="setTarget">{score.target ?? copy.emptyValue}</span>}
        </>}
      </div>
      {cloud ? <LiftCat key={data.username} {...data.liftProgress}/> : <Mascot item={current} paused={mode === 'Paused'}/>}
    </div>
    <div className="queue-progress"><progress max={score?.target || 1} value={score?.done || 0} aria-label={copy.progressLabel}/></div>
    {cloud && (!current || current.mode === 'free') && <label className="auto-start-switch" title={copy.autoSetStops}>
      <span>{copy.autoSetOption}</span>
      {remaining == null && <small>{copy.autoSetNeedsLimit}</small>}
      <input type="checkbox" role="switch" aria-label={copy.autoSetOption} checked={autoStart}
        disabled={busy || (!autoStart && !remaining)} onChange={toggleAutoStart}/>
    </label>}
    {canEdit && editingTarget && <form className="url-row set-target-form" onSubmit={saveTarget}
      onKeyDown={event => {if (event.key === 'Escape' && !busy) closeEditor();}}>
      <label htmlFor="setTargetInput">{copy.setTargetLabel}</label>
      <input id="setTargetInput" className="control" name="target" type="number" autoFocus onFocus={event=>event.target.select()}
        min={Math.max(setGoal.min, (current?.done ?? 0) + 1)} max={setGoal.max}
        defaultValue={current?.auto_target ?? current?.target ?? readyTarget} required disabled={busy}/>
      <button className="btn btn-primary" disabled={busy}>{copy.saveTargetButton}</button>
      <button type="button" className="btn btn-text" disabled={busy} onClick={closeEditor}>{copy.cancelTargetButton}</button>
    </form>}
    <SetActions data={data} busy={busy} cloud={cloud} cameraLink={cameraLink}
      cameraTest={cameraTest} shortcuts={shortcuts} controls={controls}/>
    <p role="status" className="hint">{error}</p>
  </section>;
}
