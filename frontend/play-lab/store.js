import {useEffect,useState,useRef} from 'react'
import {initial,transition,day} from './game.js'
import {simulateReceipt} from './useDonations.js'

import {storageKey as name, readSession, saveSession as store, storageError} from './localSession.js'
import {submitTip} from './tipRequest.js'

export function useLab(){
  const [s,set]=useState(null)
  const own=useRef(null)
  const [now,clock]=useState(Date.now)
  const [error,warn]=useState('')
  async function run(fn,repair=false) {
    if(!navigator.locks) {warn('Open this local preview in a browser with Web Locks.');return false}
    try{
      return await navigator.locks.request(name,()=>{
        let value
        try {value=readSession()}
        catch(e){
          if(!(e instanceof SyntaxError)) throw e
          set(null)
          if(!repair) throw e
        }
        return fn(value)
      })
    }catch(e){warn(storageError(e));return false}
  }
  useEffect(()=>{
    const sync=()=>run(value=>set(value||store(initial(crypto.randomUUID()))))
    sync()
    const listen=e=>{if(e.key===name || !e.key) sync()}
    window.addEventListener('storage',listen)
    const timer=setInterval(()=>clock(Date.now()),500)
    return ()=>{clearInterval(timer);window.removeEventListener('storage',listen)}
  },[])
  function act(type,key,count){
    return run(async value=>{
      if(!value && type==='reset' && !s){
        const fresh=store(initial(crypto.randomUUID()))
        set(fresh)
        warn('')
        return fresh
      }
      // Acknowledgements commute only for the very same challenge result.
      const sameResult=type==='dismiss' && s?.result && value?.result &&
        s.resultRevision!=null && s.resultRevision===value.resultRevision
      const chained=value?.rev===own.current?.rev && own.current?.base===s && !['buy','tip'].includes(type)
      if(!value || value.id!==s?.id || (value.rev!==s.rev && !sameResult && !chained)) {
        if(value) set(value)
        if(type!=='tick') warn('Play changed in another tab. Check the latest state.')
        return false
      }
      if(type==='tip'){
        try{
          const next=await submitTip(value,key,{
            uuid:()=>crypto.randomUUID(),send:simulateReceipt,
            save:next=>{store(next);set(next)}
          })
          warn('')
          return next
        }catch(e){warn(e instanceof DOMException?storageError(e):e.message);return false}
      }
      if(value.pendingTip && !['tick','reset'].includes(type)){
        warn('Retry your pending tip in Support before continuing.')
        return false
      }
      const next=type==='reset'?initial(crypto.randomUUID()):transition(value,{type,key,count})
      if(next===value) return false
      store(next)
      own.current={rev:next.rev,base:s}
      set(next)
      warn('')
      return next
    },type==='reset' && !s)
  }
  useEffect(()=>{
    if(s && (day(now)!==s.today || s.invite?.until<=now)) act('tick')
  },[s,now])
  return {s,act,now,error,warn}
}
