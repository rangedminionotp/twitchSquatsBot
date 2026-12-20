import {channelRewardRules, groupRewardRules} from './cloudConsoleData.js';
import {bonusPreview} from '../../../static/cloud/rewardMath.mjs';
import {defaultSetVolume, setPicks} from '../overlay/setFX.js';
import {giftClips, giftTiersEnabled, selectedClips, soundDefaults} from '../overlay/daydream.js';

export const palettes = {
  classic:['Dark','#c5abff','#edf4f7','#0f1922'],
  light:['Light','#6336b0','#272132','#faf7ff'],
  transparent:['Transparent','#d7bcff','#ffffff','#131219'],
  sunset:['Pixel Sunset','#ffe293','#fff8ff','#29153e'],
  mint:['Mint','#78e4ce','#edf4f7','#102526'],
  peach:['Peach','#ffbf9a','#fff3ed','#301f24'],
  midnight:['Midnight','#96c9ff','#edf4f7','#070c23'],
  orchid:['Orchid','#ffacec','#fff4ff','#181021'],
  arcade:['Arcade','#c9ff68','#f3ffe8','#17172c'],
};

export const metrics = {owed:'Squats owed',today:'Today',progress:'Current set'};
export const proPalettes = ['midnight','orchid','arcade'];

export const freePalettes = Object.keys(palettes).filter(id=>!proPalettes.includes(id));
export function canApplyTheme(theme,pro) {
  return !proPalettes.includes(theme.palette) || pro===true;
}

export function editorTheme(theme,animation) {
  const subAnimations = selectedClips(theme ?? {},animation ?? 'both');
  const giftAnimations = giftClips(theme ?? {},subAnimations);
  return {palette:'classic',font:'system',compact:false,mascot:true,leaders:true,
    layout:theme?.compact?'compact':'horizontal',cat:'classic',owed:true,today:true,
    progress:true,session:true,...soundDefaults,rotate:true,
    setVolume:defaultSetVolume,...theme,setAnimations:setPicks(theme ?? {}),
    giftAnimations,giftTiers:giftTiersEnabled(theme ?? {},giftAnimations),
    animation:animation ?? 'both',subAnimations,peachyDaydream:subAnimations.length>0};
}

export function changePalette(theme,palette) {
  const {textColor,numberColor,backgroundColor,...rest} = theme;
  return {...rest,palette};
}

export function sameDesign(a,b) {
  return Object.keys({...a,...b}).every(key=>a[key]===b[key] ||
    (['subAnimations','giftAnimations','setAnimations'].includes(key) && a[key]?.join(',')===b[key]?.join(',')));
}

export function startDesign(base,firstVisit=false) {
  const theme = firstVisit ? {...changePalette(base,'sunset'),cat:'lift'} : base;
  return {base,theme,past:firstVisit?[base]:[],future:[]};
}

// The stack only stores appearance settings, never counts, test events or source URLs.
export function designHistory(state,action) {
  const {theme,past,future} = state;
  switch (action.type) {
    case 'undo':
      return past.length ? {...state,theme:past.at(-1),past:past.slice(0,-1),future:[theme,...future]} : state;
    case 'redo':
      return future.length ? {...state,theme:future[0],past:[...past,theme],future:future.slice(1)} : state;
    case 'edit':
      if (sameDesign(theme,action.theme)) return state;
      return {...state,theme:action.theme,past:action.continuous ? past : [...past.slice(-49),theme],future:[]};
    case 'saved':
      return {...state,base:theme};
    case 'discard':
      return startDesign(action.theme);
    case 'refresh':
      return sameDesign(state.base,action.theme) || !sameDesign(state.base,theme)
        ? state : startDesign(action.theme);
    default:
      return state;
  }
}

// Use configured thresholds. Unconfigured sources only demonstrate the reaction.
export function previewChoices(rules) {
  const rewards = groupRewardRules(channelRewardRules(rules)).flat();
  const sub = rewards.find(r=>r.kind==='sub');
  const bits = rewards.find(r=>r.kind==='bits');
  const fries = rewards.find(r=>r.kind==='fries');
  return [
    {kind:'sub',label:sub?.unit ? sub.unit+' subs':'Sub',delta:sub?.reps},
    {kind:'bits',label:bits?.unit ? bits.unit.toLocaleString('en-US')+' Bits':'Bits',delta:bits?.reps},
    {kind:'fries',label:fries?.unit ? fries.unit+' feeds':'Feed cat',delta:fries?.reps},
    {kind:'rep',label:'+1 rep'},
  ];
}

export function stretcherTrial(rules = {}) {
  const quantity = 5;
  const delta = rules.trigger_mode==='points' ? 0 :
    bonusPreview('gift',quantity,{bonuses:[],...rules},{}).total;
  return {kind:'gift',label:'5 gift subs',quantity,delta};
}

export function simulatedOverlay(state,trial) {
  if (!trial || (!state && !trial.daydream)) return state;
  if (!state) state = {};
  const {preview,support,fries,...next} = state;
  const {kind,id,label,delta} = trial;
  const done = kind==='rep';
  const owed = state.owed;
  if (done) {
    if (owed!=null) next.owed = Math.max(0,owed-1);
    if (state.completed_periods) {
      next.completed_periods = Object.fromEntries(Object.entries(state.completed_periods).map(([k,v])=>[k,v==null?v:v+1]));
    }
    if (state.challenge) next.challenge = {...state.challenge,done:Math.min(state.challenge.done+1,state.challenge.target)};
    if (state.stream?.state==='live') next.stream = {...state.stream,completed:state.stream.completed+1};
    next.preview = {id,animation:next.challenge && next.challenge.done===next.challenge.target ? 'complete':'rep'};
  } else {
    const feeding = kind==='fries';
    const reaction = feeding ? 'fries' : 'surprise';
    next.preview = {id,animation:reaction,viewerEvent:true};
    if (trial.daydream) {
      next.preview.daydream = {id,kind,viewer:'Preview',added:delta ?? 0,clip:trial.clip};
      if (kind==='gift') next.preview.daydream.quantity = trial.quantity;
      next.preview.onFinish = trial.onFinish;
    }
    if (delta!=null && owed!=null) {
      next.owed = Math.max(0,owed+delta);
      if (feeding) next.fries={id,viewer:'Preview',removed:owed-next.owed};
      else next.support={id,viewer:label,added:delta};
    }
  }
  return next;
}
