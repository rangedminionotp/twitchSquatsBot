import {catalog,defaults,metrics,presets,seeds} from '../../shared/overlay/catalog.js';
import {editorTheme} from '../../shared/overlay/overlayDesign.js';
import {giftTiers} from '../../shared/overlay/daydream.js';

export const uid = ()=>crypto.randomUUID();
export function layer(type,patch={},registry=catalog) {
  return {id:uid(),type,visible:true,props:defaults(registry.layers[type],patch)};
}
export function action(type='clip',patch={},registry=catalog) {
  return {id:uid(),type,props:defaults(registry.actions[type],patch)};
}
export function tier(min,picks,volume=70,exact=false) {
  return {id:uid(),min,exact,action:action('clip',picks ? {picks,volume,mode:picks.length>1?'shuffle':'single'}:{})};
}
export function rule(type,slotId=null,registry=catalog) {
  const def=registry.triggers[type];
  return {id:uid(),enabled:true,trigger:{type,slotId,props:defaults(def)},tiers:[tier(def.initial)]};
}
export const sorted = tiers=>[...tiers].sort((a,b)=>a.min-b.min);
export function addRule(doc,type,label,registry=catalog) {
  const def=registry.triggers[type];
  const slot=def.slot && {id:uid(),kind:def.slot,label:label||def.title};
  const next=rule(type,slot?.id,registry);
  if (seeds[type]) next.tiers=seeds[type].map(args=>tier(...args));
  return {...doc,slots:slot?[...doc.slots,slot]:doc.slots,rules:[...doc.rules,next]};
}
export const update = (items,id,patch)=>items.map(x=>x.id===id ? {...x,...patch}:x);
export const without = (items,id)=>items.filter(x=>x.id!==id);
export function move(items,id,index) {
  const item=items.find(x=>x.id===id);
  const list=without(items,id);
  if (!item || index<0 || index>list.length) return items;
  list.splice(index,0,item);
  return list;
}
export function duplicate(items,id) {
  const index=items.findIndex(x=>x.id===id);
  const copy={...structuredClone(items[index]),id:uid()};
  return [...items.slice(0,index+1),copy,...items.slice(index+1)];
}
export function preset(key,registry=catalog) {
  const {name,palette,layout,layers,events}=presets[key];
  let doc={schemaVersion:2,id:uid(),name,classic:false,inheritAlerts:false,slots:[],rules:[],
    layers:layers.map(([type,patch])=>layer(type,patch,registry))};
  for (const type of events) doc=addRule(doc,type,undefined,registry);
  return {...editorTheme({palette,layout,compact:layout==='compact',cat:'lift',template:doc}),bindings:{}};
}

// Stable virtual identities prevent an account heartbeat from resetting a draft.
// Keep the old layout until the broadcaster edits the layer stack.
export const legacyFields={count:'owed',cat:'mascot',progress:'progress',period:'today',session:'session',top:'leaders'};
export function classicLayers(theme) {
  const overrides={cat:{cat:theme.cat},period:{rotate:theme.rotate}};
  return Object.entries(legacyFields).map(([type,key])=>({type,id:'classic-'+type,
    visible:theme[key]!==false,props:defaults(catalog.layers[type],overrides[type])}));
}
export function migrate(theme,animation=theme?.animation,bindings={}) {
  if (theme?.template && theme.template.schemaVersion!==2) throw Error('Unsupported template version.');
  const base=editorTheme(theme,animation);
  return {...base,bindings:theme?.bindings??bindings,template:theme?.template??{
    schemaVersion:2,id:'original',name:'My overlay',classic:true,inheritAlerts:true,slots:[],layers:[],rules:[]}};
}

// Explicitly editing an inherited event starts with the existing exact exceptions.
export function customizeEvent(theme,type) {
  const doc=addRule(theme.template,type);
  const group=catalog.triggers[type].legacy;
  const picks=theme[group+'Animations'];
  if (theme.template.inheritAlerts && group && (!picks?.length || !theme.mascot))
    doc.rules.at(-1).enabled=false;
  if (theme.template.inheritAlerts && picks?.length) {
    const quantity=catalog.triggers[type].initial;
    const volume=theme[group==='gift'?'stretcherVolume':group+'Volume'];
    const tiers=[tier(quantity,picks,volume)];
    if (group==='gift' && theme.giftTiers)
      tiers.push(...Object.entries(giftTiers).map(([key,x])=>tier(x.quantity,[key],volume,true)));
    doc.rules.at(-1).tiers=tiers;
  }
  return doc;
}
export function layerName(item,doc,registry=catalog) {
  const p=item.props;
  return p.label || p.text || metrics[p.source]?.[0] || doc.slots.find(s=>s.id===p.source)?.label ||
    registry.layers[item.type].title;
}
export function ruleName(item,doc,registry=catalog) {
  return doc.slots.find(s=>s.id===item.trigger.slotId)?.label || registry.triggers[item.trigger.type].title;
}
export function portable({bindings,...theme}) {
  return structuredClone(theme);
}
export function metricUses(doc,key) {
  return doc.layers.filter(item=>Object.entries(catalog.layers[item.type].fields).some(([k,f])=>
    f.source==='metrics' && [item.props[k]].flat().includes(key)));
}
