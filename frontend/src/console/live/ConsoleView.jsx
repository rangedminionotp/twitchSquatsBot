import {Maximize, Minimize} from 'lucide-react';
import {useRef, useState} from 'react';
import copy from '../../resourceProvider/console/ConsoleView.js';
import {consoleLinks, consoleSectionHref} from '../../shared/navigation/navigation.js';
import {useCurrentSet} from './sets/useCurrentSet.js';
import {useLiveShortcuts} from './useLiveShortcuts.js';
import {CurrentSet} from './sets/CurrentSet.jsx';
import {CameraCard} from './camera/CameraCard.jsx';
import {SetQueue} from './sets/SetQueue.jsx';
import {LocalTotals} from './support/LocalTotals.jsx';

export function ConsoleView({data, busy, error, change, focus, setFocus, cloud = false, cameraLink = consoleLinks.camera, settingsLink = consoleSectionHref('settings'), overlayLink = consoleLinks.overlay, onCopyOverlay, overlayCopyStatus, demo, dailyLimit, viewerRewards, interactions, guide}) {
  const {current, upcoming, stats} = data;
  const controls = useCurrentSet({data, busy, cloud, change});
  const {setsLeft} = controls;
  const shortcuts = useLiveShortcuts(setFocus);
  const cameraTest = useRef(null);
  const [demoOpen, setDemoOpen] = useState(false);
  return <div className="workspace" data-page="live" data-cloud={cloud} data-focus={focus}>
    <div className="workspace-heading"><h1>{copy.title}</h1><button className="btn btn-text" id="focusMode" aria-pressed={focus} onClick={() => setFocus(value => !value)}>{cloud && (focus ? <Minimize size={16} aria-hidden="true"/> : <Maximize size={16} aria-hidden="true"/>)}{focus ? copy.exitFocusButton : copy.focusButton}</button></div>
    {!focus && guide}
    <div className="dashboard-grid">
      <div className="stack">
        {demo && demoOpen && !focus ? demo : <CurrentSet data={data} busy={busy} error={error} cloud={cloud}
          cameraLink={cameraLink} cameraTest={cameraTest} shortcuts={shortcuts} controls={controls}/>}
        {cloud && !focus && <div className="live-today">
          <div className="live-owed-inline"><strong>{stats?.owed_squats ?? copy.emptyValue}</strong><span>{copy.squatsOwed}</span></div>
          {dailyLimit}
          <div className="live-sets-left"><strong>{setsLeft ?? copy.emptyValue}</strong><span>{copy.setsLeft(setsLeft)}</span></div>
        </div>}
        {!focus && demo && <button className="btn btn-text" onClick={()=>setDemoOpen(!demoOpen)}>
          {demoOpen ? 'Back to current set' : 'Try a demo set'}
        </button>}
      </div>
      <aside className="stack tool-column">
        <CameraCard data={data} cloud={cloud} busy={busy} change={change} focus={focus} cameraTest={cameraTest}
          cameraLink={cameraLink} settingsLink={settingsLink} onCopyOverlay={onCopyOverlay} overlayCopyStatus={overlayCopyStatus}/>
        {viewerRewards}
        {interactions}
        {!data.streamerSets && <SetQueue upcoming={upcoming} current={current} cloud={cloud} busy={busy} queue={controls.queue}/>}
        {!cloud && <a href={overlayLink} target="_blank" rel="noopener">{copy.openObsOverlay}</a>}
      </aside>
    </div>
    {!focus && !cloud && <LocalTotals stats={stats}/>}
  </div>;
}
