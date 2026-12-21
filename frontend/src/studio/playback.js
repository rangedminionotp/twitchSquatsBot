// @ts-check
import {makeShuffle} from '../overlay/daydream.js';
import {catalog,limits} from './catalog.js';

/** @param {import('./catalog.js').Rule[]} rules @param {import('./catalog.js').Signal} event */
export function match(rules,event,registry=catalog) {
  if (!Number.isFinite(event.quantity) || event.quantity < limits.tierMinimum ||
      (!registry.triggers[event.type]?.decimal && !Number.isSafeInteger(event.quantity))) return null;
  const rule=rules.find(r=>r.enabled && r.trigger.type===event.type &&
    (r.trigger.slotId??null)===(event.slotId??null));
  if(!rule) return null;
  const tier=rule.tiers.filter(t=>t.min===event.quantity||(!t.exact&&t.min<event.quantity))
    .sort((a,b)=>b.min-a.min)[0];
  return tier ? {rule,tier}:null;
}

export function createPlayer(random=Math.random) {
  const history=new Map();
  return (doc,signal)=>{
    const hit=match(doc.rules,signal);
    if (!hit) return null;
    const {rule,tier}=hit;
    const {type,props}=tier.action;
    const effect={type,props,rule:rule.id,min:tier.min};
    const event={...signal,kind:signal.kind??signal.type,effect};
    if(type!=='clip') return event;
    if(!Array.isArray(props.picks)||!props.picks.length)return null;
    const key=JSON.stringify([doc.id,rule.id,tier.id,props.mode,props.picks]);
    const state=history.get(key)??{draw:makeShuffle(random),index:0};
    const clip=props.mode==='shuffle'?state.draw(props.picks):props.picks[state.index++%props.picks.length];
    history.set(key,state);
    if(history.size>256) history.delete(history.keys().next().value);
    return {...event,clip};
  };
}

export function input(item) {
  return {...item,type:item.kind==='resub'?'sub':item.kind,quantity:item.quantity??1};
}
export function legacyAllowed(doc,kind) {
  return !doc || (doc.inheritAlerts && !doc.rules.some(r=>r.trigger.type===kind));
}
export function signalInbox() {
  const seen=new Set();
  let lifetime;
  return (snapshot,doc,play)=>{
    const events=[...(snapshot?.signals??[])];
    const manual=snapshot?.preview;
    if(manual?.rule) events.push({...manual,id:'preview:'+manual.id});
    const reps=snapshot?.lifetime;
    if (Number.isSafeInteger(reps)) {
      if(lifetime!=null && reps>lifetime) events.push({id:'rep-'+reps,kind:'rep',quantity:1});
      lifetime=Math.max(lifetime??0,reps);
    }
    const fresh=[];
    for(const event of events) {
      if(!event.id||seen.has(event.id)) continue;
      seen.add(event.id);
      if(event.rule) {
        const rule=doc?.rules.find(r=>r.id===event.rule && r.enabled);
        const tier=rule?.tiers.find(t=>t.id===event.tier);
        if(tier && (tier.action.type==='clip'?tier.action.props.picks.includes(event.clip):event.clip===null))
          fresh.push({...event,preview:true,effect:tier.action});
        continue;
      }
      const result=doc&&play(doc,input(event));
      if(result) fresh.push(result);
    }
    while(seen.size>Math.max(events.length,256)) seen.delete(seen.values().next().value);
    return fresh;
  };
}
export function simulation(rule,quantity,registry=catalog) {
  const {type,slotId}=rule.trigger;
  return {type,slotId,quantity:registry.triggers[type].unit?quantity:1,viewer:'Preview',id:crypto.randomUUID()};
}
