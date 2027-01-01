// @ts-check
import limits from '../../../../static/cloud/studio/limits.json' with {type:'json'};
import layers from '../../../../static/cloud/studio/layers.json' with {type:'json'};
import actions from '../../../../static/cloud/studio/actions.json' with {type:'json'};
import triggers from '../../../../static/cloud/studio/triggers.json' with {type:'json'};
import metrics from '../../../../static/cloud/studio/metrics.json' with {type:'json'};
import assets from '../../../../static/cloud/studio/assets.json' with {type:'json'};
import themes from '../../../../static/cloud/studio/themes.json' with {type:'json'};
import presets from '../../../../static/cloud/studio/presets.json' with {type:'json'};
import seeds from '../../../../static/cloud/studio/seeds.json' with {type:'json'};

/** @typedef {string|boolean|number|string[]} Value
 * @typedef {Record<string,Value>} Props
 * @typedef {{label:string,kind:string,default:Value,source?:string,options?:Record<string,string>,widget?:string,min?:number,max?:number,step?:number,maxLength?:number,minItems?:number,maxItems?:number,visibleWhen?:{key:string,equals:Value}}} Field
 * @typedef {{title:string,fields:Record<string,Field>,single?:{mode:string,items:string,value:string}}} Definition
 * @typedef {{id:string,type:string,props:Props}} Instance
 * @typedef {Instance & {visible:boolean}} Layer
 * @typedef {{id:string,min:number,exact:boolean,action:Instance}} Tier
 * @typedef {{id:string,enabled:boolean,trigger:{type:string,slotId:string|null,props:Props},tiers:Tier[]}} Rule
 * @typedef {{id:string,kind:'metric'|'reward',label:string}} Slot
 * @typedef {{schemaVersion:2,id:string,name:string,classic:boolean,inheritAlerts:boolean,slots:Slot[],rules:Rule[],layers:Layer[]}} Template
 * @typedef {{type:string,slotId?:string|null,quantity:number}} Signal
 * @typedef {{layers:Record<string,Definition>,actions:Record<string,Definition>,triggers:Record<string,Definition & {slot?:string,legacy?:string,unit:string|null,initial:number,decimal?:boolean,inputLabel?:string,tipProvider?:string,rewardKey?:string}>}} Catalog
 */
/** @type {Catalog} */
export const catalog = {layers,actions,triggers};
export {assets,metrics,themes,presets,seeds,limits};

export const entries = (obj,fn)=>Object.fromEntries(Object.entries(obj).map(([k,v])=>[k,fn(v,k)]));
export const grouped = group=>Object.fromEntries(Object.entries(assets).filter(([,a])=>a.group===group));
export const titlesOf = obj=>entries(obj,x=>x.title);
// Keep the saved clip ID stable when an event has its own artwork.
export const mediaName = (id,kind)=>assets[id]?.eventMedia?.[kind] ?? id;
export const posterPath = (id,kind)=>'/assets/'+mediaName(id,kind)+'-poster.'+(assets[id].player==='sprite'||assets[id].posterOnly?'png':'webp');
export function sources(slots) {
  return {animations:titlesOf(assets),metrics:{...entries(metrics,v=>v[0]),
    ...Object.fromEntries(slots.filter(s=>s.kind==='metric').map(s=>[s.id,s.label]))}};
}

/** @param {Definition} definition @param {Props} patch */
export function defaults(definition,patch={}) {
  return {...entries(definition.fields,f=>structuredClone(f.default)),...patch};
}
export function fieldsFor(definition,props) {
  return Object.entries(definition.fields).filter(([,f])=>!f.visibleWhen || props[f.visibleWhen.key]===f.visibleWhen.equals);
}
export const optionsFor = (field,options)=>field.source ? options[field.source] : field.options;
export const validTierMinimum = n=>Number.isSafeInteger(n)&&n>=limits.tierMinimum&&n<=limits.tierMaximum;

export function availableTriggers(doc,registry=catalog) {
  if (doc.rules.length >= limits.rules) return [];
  return Object.entries(registry.triggers).filter(([type,d]) =>
    d.slot ? doc.slots.length < limits.slots : !doc.rules.some(r=>r.trigger.type===type));
}
