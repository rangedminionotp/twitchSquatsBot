import {SquatCat} from './cat/SquatCat.tsx';
import {usePoseDepth} from './usePoseDepth.js';

const catModes = {standby:'idle', counting:'live', paused:'paused', complete:'done'};

export function BroadcastMascot({mode, repId, supportId}) {
  const depth = usePoseDepth(mode === 'counting');
  return <SquatCat mode={catModes[mode]} repId={repId} supportId={supportId} depth={depth} size="100%"/>;
}
