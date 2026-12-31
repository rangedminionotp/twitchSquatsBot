import {useEffect,useState} from 'react'

const topic='exerfries.play-lab.donations'
async function request(body){
  const response=await fetch('/lab/donations',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
    credentials:'omit',signal:AbortSignal.timeout(8000)
  })
  if(!response.ok) throw new Error('Local Donations unavailable. Refresh to try again.')
  const data=await response.json()
  if(data.error) throw Object.assign(Error(data.error),{rejected:data.rejected===true})
  return data
}

// Run under the same per-browser lock as other Play actions. Never send a tip
// from a link click, a navigation return, or a request to preview a video.
export async function simulateReceipt(id,amount,revision,event){
  return request({action:'simulate',id,amount,revision,event})
}
export function useDonations(id){
  const [settings,set]=useState(null)
  const [error,warn]=useState('')
  function publish(next){
    set(next)
    warn('')
    const bus=new BroadcastChannel(topic)
    bus.postMessage(id)
    bus.close()
  }
  useEffect(()=>{
    let alive=true,timer,seq=0
    const bus=new BroadcastChannel(topic)
    async function refresh(){
      const token=++seq
      try{
        const data=await request({id,action:'read'})
        if(!alive||seq!==token) return
        set(data.settings)
        warn('')
        clearTimeout(timer)
        timer=setTimeout(refresh,Math.max(500,data.settings.expires-Date.now()+100))
      } catch(e){
        if(alive&&seq===token){warn(e.message);set(null)}
      }
    }
    bus.onmessage=e=>{if(e.data===id) refresh()}
    window.addEventListener('focus',refresh)
    refresh()
    return ()=>{alive=false;bus.close();clearTimeout(timer);window.removeEventListener('focus',refresh)}
  },[id])
  async function save(draft){
    const data=await request({action:'edit',id,revision:draft.revision,draft})
    publish(data.settings)
  }
  return {settings,error,save,publish}
}
