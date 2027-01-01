import copy from '../../resourceProvider/overlay/OverlayView.js';
import {alertMedia} from '../../shared/overlay/daydream.js';
import {setGain} from '../../shared/overlay/setFX.js';
import {SetCelebration} from './players/SetCelebration.jsx';
import {StudioEffect} from './players/StudioEffect.jsx';
import {PeachyDaydream} from './players/PeachyDaydream.jsx';
import {SeasonalClip} from './players/SeasonalClip.jsx';

export function OverlayAlert({dream, queued, finish, theme, embedded, preview}) {
  if (!dream) return null;
  if (dream.kind==='seasonal') return <SeasonalClip key={dream.id} event={dream} theme={theme}
      silent={embedded} onFinish={finish}/>;
  if (dream.effect) return <StudioEffect key={dream.id} event={dream} theme={theme}
      silent={embedded && dream===queued} onFinish={dream===queued?finish:preview.onFinish}/>;
  if (dream.kind==='set') return <div className="cloud-daydream" role="status">
      <SetCelebration key={dream.id} clip={dream.clip} gain={setGain(theme,embedded)} onFinish={finish}/>
      <div className="dream-caption"><strong>{copy.setCelebration}</strong>
        <span>{dream.preview ? copy.setPreview : copy.setReps(dream.reps)}</span>
      </div>
    </div>;
  return <PeachyDaydream key={dream.id} event={dream}
      media={alertMedia(dream.clip,theme,embedded,dream!==queued,dream.kind)}
      onFinish={dream===queued ? finish : preview.onFinish}/>;
}
