// Local preview only. All tabs share one serialized, versioned demo session.
export const storageKey='exerfries.play-lab.v1'

export function readSession(){
  const raw=localStorage.getItem(storageKey)
  if(raw===null) return null
  const s=JSON.parse(raw)
  if(!s?.id || !Number.isSafeInteger(s.rev) || !Array.isArray(s.feed) ||
     !Array.isArray(s.history) || !s.remainder || !Number.isSafeInteger(s.round))
    throw new SyntaxError('Invalid session')
  return s
}

export function saveSession(s){
  localStorage.setItem(storageKey,JSON.stringify(s))
  return s
}

export function storageError(e){
  if(e instanceof SyntaxError) return 'Local save is damaged. Export it or reset this demo.'
  if(e.name==='QuotaExceededError') return 'Local storage is full. Free some space and retry.'
  if(e.name==='SecurityError') return 'Allow local site data to play.'
  return 'Could not update this local session. Refresh and try again.'
}

export function exportSave(){
  const raw=localStorage.getItem(storageKey)
  if(raw===null) return
  const url=URL.createObjectURL(new Blob([raw],{type:'application/octet-stream'}))
  const link=document.createElement('a')
  link.download='exerfries-local-save.json'
  link.href=url
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
