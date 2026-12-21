import {catalog,limits,validTierMinimum,metrics,defaults,sources,optionsFor,themes} from './catalog.js';
import {editorTheme} from '../console/overlayDesign.js';
import {allSubClips,allGiftClips} from '../overlay/daydream.js';
import {allSetClips} from '../overlay/setFX.js';

const check=(ok,hint='Invalid template or unsupported version.')=>{if(!ok) throw Error(hint);};
const record=x=>x && typeof x==='object' && !Array.isArray(x);
const exact=(o,keys)=>check(record(o) && Object.keys(o).sort().join(' ')===keys.split(' ').sort().join(' '));
const list=(x,n,min=0)=>{check(Array.isArray(x)&&x.length<=n&&x.length>=min);return x;};
export const validText=(value,max)=>typeof value==='string' && [...value].length<=max &&
  !/[<>\p{Cc}\p{Cs}]|https?:\/\//iu.test(value);
const color=value=>typeof value==='string' && /^#[0-9a-f]{6}$/i.test(value);
const select=(value,f,options)=>typeof value==='string' && Object.hasOwn(optionsFor(f,options),value);
const validators={
  select,color,toggle:value=>typeof value==='boolean',
  text:(value,f)=>validText(value,f.maxLength),
  range:(v,f)=>Number.isSafeInteger(v)&&v>=f.min&&v<=f.max&&(v-f.min)%f.step===0,
  multi:(v,f,options)=>list(v,f.maxItems,f.minItems).every(x=>select(x,f,options))&&new Set(v).size===v.length,
};
export function validateProps(def,props,options) {
  check(record(props)&&Object.keys(props).every(key=>Object.hasOwn(def.fields,key)));
  const result=defaults(def,props);
  for(const [key,f] of Object.entries(def.fields))
    check(validators[f.kind](result[key],f,options),'Check '+f.label+'.');
  return result;
}
export function validateDocument(input,registry=catalog) {
  const doc=structuredClone(input);
  exact(doc,'schemaVersion id name classic inheritAlerts slots layers rules');
  check(doc.schemaVersion===2 && validText(doc.name,limits.nameLength)&&doc.name.trim()&&
    typeof doc.classic==='boolean'&&typeof doc.inheritAlerts==='boolean');
  const ids=new Set(['__proto__','constructor','prototype']);
  function register({id}) {
    check(typeof id==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(id)&&!ids.has(id));ids.add(id);
  }
  register(doc);
  const slots=new Map();
  for(const s of list(doc.slots,limits.slots)) {
    exact(s,'id kind label');register(s);
    check(!Object.hasOwn(metrics,s.id)&&['metric','reward'].includes(s.kind)&&validText(s.label,limits.nameLength)&&s.label.trim());
    slots.set(s.id,s.kind);
  }
  const options=sources(doc.slots);
  function instance(item,defs) {
    register(item);
    check(typeof item.type==='string'&&Object.hasOwn(defs,item.type));
    item.props=validateProps(defs[item.type],item.props,options);
  }
  for(const item of list(doc.layers,limits.layers)) {
    exact(item,'id visible type props');check(typeof item.visible==='boolean');instance(item,registry.layers);
  }
  const keys=new Set(),linked=new Set();
  for(const r of list(doc.rules,limits.rules)) {
    exact(r,'id enabled trigger tiers');register(r);check(typeof r.enabled==='boolean');
    exact(r.trigger,'type slotId props');
    const {type,slotId}=r.trigger;
    check(typeof type==='string'&&Object.hasOwn(registry.triggers,type));
    const def=registry.triggers[type];
    r.trigger.props=validateProps(def,r.trigger.props,options);
    check(def.slot?slots.get(slotId)===def.slot:slotId===null);
    linked.add(slotId);
    const key=type+'/'+slotId;
    check(!keys.has(key));keys.add(key);
    const seen=new Set();
    for(const t of list(r.tiers,limits.tiers,1)) {
      exact(t,'id min exact action');register(t);
      check(validTierMinimum(t.min)&&!seen.has(t.min)&&
        typeof t.exact==='boolean'&&(def.unit||(t.min===1&&!t.exact)),'Check tier quantities.');
      seen.add(t.min);
      exact(t.action,'id type props');instance(t.action,registry.actions);
      const p=t.action.props;
      const constraint=registry.actions[t.action.type].single;
      if(constraint && p[constraint.mode]===constraint.value) check(p[constraint.items].length===1);
    }
  }
  for(const [id,kind] of slots) if(kind==='reward') check(linked.has(id));
  return doc;
}
export function importDesign(raw) {
  check(new TextEncoder().encode(raw).length<=49152,'Template too large.');
  const data=JSON.parse(raw);
  check(record(data)&&Object.hasOwn(data,'template'));
  const template=validateDocument(data.template);
  const schema=editorTheme({});
  const picks={subAnimations:allSubClips,giftAnimations:allGiftClips,setAnimations:allSetClips};
  const enums={palette:Object.keys(themes),layout:['compact','horizontal','vertical'],font:['system','mono','rounded'],
    cat:['classic','lift','radio'],animation:['both','surprise','fries','off'],stretcherSound:['mochi','arcade','off']};
  for (const [k,v] of Object.entries(data)) {
    if (k==='template') continue;
    if (['numberColor','textColor','backgroundColor'].includes(k)) check(color(v));
    else if(Object.hasOwn(picks,k)) check(Array.isArray(v)&&v.every(x=>picks[k].includes(x))&&new Set(v).size===v.length);
    else if(Object.hasOwn(enums,k)) check(enums[k].includes(v));
    else if(typeof schema[k]==='number') check(Number.isSafeInteger(v)&&v>=0&&v<=100);
    else check(Object.hasOwn(schema,k)&&typeof schema[k]==='boolean'&&typeof v==='boolean');
  }
  const theme=editorTheme(data,data.animation);
  check(theme.compact===(theme.layout==='compact')&&(theme.owed||theme.today||theme.progress));
  check(data.peachyDaydream==null||data.peachyDaydream===theme.peachyDaydream);
  return {...theme,template,bindings:{}};
}
