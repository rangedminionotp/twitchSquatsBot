import {Copy, Layers} from 'lucide-react';
import copy from '../../../resourceProvider/console/ConsoleView.js';
import {CloudCameraPreview} from './CloudCameraPreview.jsx';

export function CameraCard({data, cloud, busy, change, focus, cameraTest, cameraLink, settingsLink,
                            onCopyOverlay, overlayCopyStatus}) {
  const {current, cameraMode, cameraStatus} = data;
  return <section id="cameraCard" className="card">
    {!cloud && <div className="card-head"><h2>{copy.camera}</h2><select className="control" id="cameraModeSelect" aria-label={copy.cameraMode} disabled={busy} value={cameraMode} onChange={event => change('camera', {mode:event.target.value})}><option value="webcam">{copy.webcam}</option><option value="capture">{copy.freeCapture}</option></select></div>}
    {cloud
      ? <CloudCameraPreview testRef={cameraTest} focus={focus} url={data.cameraFeedUrl} cameraLink={cameraLink} tracking={current?.camera_connected} desktop={data.desktop}/>
      : <div className="camera-viewfinder"><span>{cameraStatus.label}</span><a className="btn btn-secondary camera-open" href={cameraLink} target="_blank" rel="noopener">{copy.openCamera}</a></div>}
    {!cloud && <p className="hint">{cameraStatus.detail}</p>}
    {cloud && onCopyOverlay && <button type="button" className="btn btn-text" onClick={onCopyOverlay}><Copy size={18} strokeWidth={1.75} aria-hidden="true"/>{copy.copyOverlayUrl}</button>}
    <a className="btn btn-text" href={settingsLink}>{cloud ? <><Layers size={18} strokeWidth={1.75} aria-hidden="true"/>{copy.streamlabsSetup}</> : copy.cameraSettings}</a>
    {overlayCopyStatus && <p className="hint" role="status">{overlayCopyStatus}</p>}
  </section>;
}
