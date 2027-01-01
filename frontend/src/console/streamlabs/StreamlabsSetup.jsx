import {AnimationSender} from '../../studio/alerts/AnimationSender.jsx';
import copy from '../../resourceProvider/console/CloudConsole.js';
import {OverlayEditor} from '../../studio/editor/OverlayEditor.jsx';
import {OverlayPreview} from '../../studio/preview/OverlayPreview.jsx';
import {AutoCount} from '../counter/AutoCount.jsx';
import {SourceActions} from './SourceActions.jsx';

export function StreamlabsSetup({loadRewards,snapshot, busy, mutate, error}) {
  const {url, legacy} = snapshot.overlay_link ?? {};
  return <main className="workspace stack streamlabs-setup">
    <header>
      <h1>{copy.integrationTitle}</h1>
      <p>{copy.integrationDescription}</p>
    </header>
    <section className="card overlay-source" aria-labelledby="squat-overlay-title">
      <div className="source-row">
        <h2 id="squat-overlay-title">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11V3l5 3a13 13 0 0 1 8 0l5-3v8c3 13-21 13-18 0Z"/><path d="M8 11v1m8-1v1m-5 3 1 1 1-1"/></svg>
          {copy.overlayTitle}
        </h2>
        {snapshot.studio && <span className="ef-caption">{copy.integrationDescription}</span>}
        <SourceActions key={url} url={url} legacy={legacy} busy={busy} mutate={mutate}/>
      </div>
      {snapshot.studio ? <OverlayEditor {...{loadRewards,url,snapshot,busy,mutate,legacy}}/>
        : <OverlayPreview url={url} snapshot={snapshot.overlay_preview}/>}
    </section>
    {!snapshot.studio && (url || legacy) && <AnimationSender key={url} {...{busy,mutate}}/>}
    {snapshot.desktop && <AutoCount {...{snapshot,busy,mutate}}/>}
    <section className="card source-row camera-source" aria-labelledby="camera-feed-title">
      <div>
        <h2 id="camera-feed-title">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="5" width="14" height="14" rx="3"/><path d="m16 10 6-4v12l-6-4"/></svg>
          {copy.cameraFeedTitle} <span>{copy.optional}</span>
        </h2>
        <p>{copy.cameraFeedHelp}</p>
      </div>
      <SourceActions key={snapshot.camera_feed_url} camera url={snapshot.camera_feed_url} busy={busy} mutate={mutate}/>
    </section>
    {error && <p role="alert">{error}</p>}
  </main>;
}
