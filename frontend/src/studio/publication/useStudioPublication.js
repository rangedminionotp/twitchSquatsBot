import {useEffect, useReducer, useState} from 'react';
import {canApplyTheme, sameDesign} from '../../shared/overlay/overlayDesign.js';
import {migrate} from '../model/document.js';
import {publicationHistory, publicationPayload, startPublication} from './publication.js';

export function useStudioPublication(snapshot, mutate) {
  const {studio,overlay_animation:animation}=snapshot;
  const base=migrate(studio.theme,animation,studio.bindings);
  const [history,dispatch] = useReducer(publicationHistory, base, value => startPublication(value, studio));
  const {theme,past,future} = history;
  const dirty = !sameDesign(theme,base);
  const stale=history.revision!==studio.revision && !sameDesign(theme,history.base);
  const locked = !canApplyTheme(theme,snapshot.plan?.pro);
  const [failed,setFailed] = useState(false);
  const [saving,setSaving] = useState(false);
  function apply(type,next,continuous=false) {
    setFailed(false);
    dispatch({type,theme:next,continuous});
  }
  const change = (fields,continuous)=>apply('edit',{...theme,...fields},continuous);

  useEffect(()=>{
    dispatch({type:'refresh',theme:base,revision:studio.revision});
  },[studio.revision,studio.pro,animation,studio.theme,studio.bindings]);

  function discardDraft() {
    setFailed(false);
    dispatch({type:'discard',theme:base,revision:studio.revision});
  }
  async function save() {
    if (saving || stale || locked || !dirty) return;
    setSaving(true);
    try {
      const result=await mutate('/api/studio/apply',publicationPayload(history));
      if(result) {dispatch({type:'saved',revision:result.revision});setFailed(false);}
      else setFailed(true);
    } catch {setFailed(true);}
    finally {setSaving(false);}
  }

  return {base, theme, past, future, dirty, stale, locked, failed, saving, apply, change, discardDraft, save};
}
