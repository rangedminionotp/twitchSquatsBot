import {designHistory, sameDesign, startDesign} from '../../shared/overlay/overlayDesign.js';
import {portable, preset} from '../model/document.js';
import {validateDocument} from '../../shared/overlay/validation.js';

export function publicationHistory(history,action) {
  const next=designHistory(history,action);
  if(next===history) {
    if(action.type==='refresh'&&sameDesign(action.theme,history.base)&&sameDesign(history.base,history.theme)
        &&history.revision!==action.revision) return {...history,revision:action.revision};
    return history;
  }
  return {...next,revision:action.revision??history.revision};
}

export function startPublication(base, studio) {
  const start = {...startDesign(base), revision:studio.revision};
  return studio.theme_saved === false
    ? publicationHistory(start, {type:'edit', theme:preset('sunset')}) : start;
}

// Only the saved revision that seeded this draft may be used for a write.
export function publicationPayload({theme, revision}) {
  validateDocument(theme.template);
  return {theme:portable(theme), bindings:theme.bindings, revision};
}
