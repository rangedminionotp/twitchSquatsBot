import {tipBlock} from './tipLedger.js'
import {transition} from './game.js'

// Write the intent before crossing the HTTP boundary. Never invent a new ID
// after an ambiguous response, even across reloads or changes to the rules.
export async function submitTip(state,draft,{save,send,uuid}){
  const reason=tipBlock(state)
  if(reason) throw Error(reason)
  const pendingTip=state.pendingTip??{
    event:uuid(),amount:draft.amount,revision:draft.revision,round:state.round
  }
  const staged=state.pendingTip?state:{...state,pendingTip,rev:state.rev+1}
  if(!state.pendingTip) save(staged)
  const {event,amount,revision,round}=pendingTip
  let response
  try{
    response=await send(state.id,amount,revision,event)
  }catch(error){
    if(error.rejected){
      const cleared={...staged,rev:staged.rev+1}
      delete cleared.pendingTip
      save(cleared)
      throw error
    }
    throw Error('No confirmation yet. Retry this tip to check the original receipt.')
  }
  const next=transition(staged,{type:'tip',key:response.receipt,round})
  if(next===staged) throw Error('Receipt mismatch. No new tip was created.')
  save(next)
  return {...next,settings:response.settings}
}
