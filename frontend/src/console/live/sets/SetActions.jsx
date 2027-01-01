import {Video} from 'lucide-react';
import copy from '../../../resourceProvider/console/ConsoleView.js';

export function SetActions({data, busy, cloud, cameraLink, cameraTest, shortcuts, controls}) {
  const {current, active, mode, connected} = data;
  const {startPause, minus, plus} = shortcuts;
  const {queue, waitingForCamera, readyTarget, autoStart, editingTarget, remaining} = controls;
  const adjust = delta => queue('rep', {item_id:current.id, delta});
  return <div id="liveActions" className="live-actions">
    {waitingForCamera ? <a ref={startPause} className="btn btn-primary set-open-camera" onClick={() => cameraTest.current?.stop()} href={cameraLink} target="_blank" rel="noopener"><Video size={18} strokeWidth={1.75} aria-hidden="true"/>{copy.openCamera}</a>
      : cloud && !current ? <button ref={startPause} id="queueStart" className="btn btn-primary" disabled={busy || editingTarget || remaining === 0}
        onClick={()=>queue('add', {target:readyTarget, autoContinue:autoStart})}>{copy.startSet}</button>
      : <button ref={startPause} id={active ? 'queuePause' : 'queueStart'} className="btn btn-primary"
        disabled={busy || !current || (!active && !connected)} onClick={() => active ? queue('pause') : queue('start', {manual:true})}>
        {active ? copy.pauseSet : mode === 'Paused' || current?.mode === 'free' || current?.started || current?.done ? copy.resumeSet : copy.startSet}
      </button>}
    {!cloud && <><span className="rep-control" data-tooltip={copy.undoTooltip}><button ref={minus} id="repMinus" className="btn btn-secondary" disabled={busy || !current?.can_undo_rep} aria-label={copy.undoOneRep} onClick={() => adjust(-1)}>{copy.decrementButtonGlyph}</button></span>
    <span className="rep-control" data-tooltip={copy.addTooltip}><button ref={plus} id="repPlus" className="btn btn-secondary" disabled={busy || !active || !current} aria-label={copy.addOneRep} onClick={() => adjust(1)}>{copy.incrementButtonGlyph}</button></span></>}
    {cloud && current?.mode === 'free' && <button className="btn btn-secondary" disabled={busy} onClick={() => queue('end')}>{copy.endFreeSet}</button>}
  </div>;
}
