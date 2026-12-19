import {useEffect, useReducer, useRef, useState} from 'react';
import {Columns2, Rows2, Minimize2, RotateCcw, Undo2, Redo2, Palette, ListChecks, Cat, Check, LockKeyhole, Ban, Bell} from 'lucide-react';
import {mascot} from '../../../static/cloud/mascot.js';
import copy from '../resourceProvider/CloudConsole.js';
import {OverlayStage} from './OverlayStage.jsx';
import {AnimationSender} from './AnimationSender.jsx';
import {AlertControls} from './AlertControls.jsx';
import {daydreamMs, makeShuffle} from '../overlay/daydream.js';
import {changePalette, editorTheme, metrics, palettes, freePalettes, proPalettes,
  canApplyTheme, startDesign, designHistory, sameDesign} from './overlayDesign.js';

const layouts = {horizontal:['Horizontal',Columns2],vertical:['Vertical',Rows2],compact:['Compact',Minimize2]};
const cats = {classic:['Classic',mascot.resting],lift:['Lifter',mascot.lift.ready],radio:['Radio',mascot.radio.still],none:['None']};
const colors = {numberColor:'Number',textColor:'Text',backgroundColor:'Background'};
const options = {...metrics,rotate:'Rotate week & month',session:'Stream totals',leaders:'Supporters'};
const panels = {'Style':Palette,'Content':ListChecks,'Pixel cat':Cat,Alerts:Bell};
const themes = ['sunset',...freePalettes.filter(key=>key!=='sunset'),...proPalettes];

function StyleControls({theme,change,select,openBeta}) {
  const id = theme.palette;
  return <>
    <h4>Theme {openBeta && <span className="ef-caption design-beta-note">{copy.freeDuringBeta}</span>}</h4>
    <div className="design-choices design-themes">
      {themes.map(key=>{
        const [name,accent,text,background] = palettes[key];
        return <button key={key} type="button" aria-pressed={id===key} onClick={()=>select(key)}
          title={openBeta && proPalettes.includes(key) ? copy.freeDuringBeta : undefined}>
          <span className={'theme-sample sample-'+key} style={{color:accent,backgroundColor:background}} aria-hidden="true">
            <span style={{color:text}}>Aa</span>123
          </span>
          <span>{name}{proPalettes.includes(key) && <small>Pro</small>}</span>
        </button>;
      })}
    </div>
    <h4>Layout</h4>
    <div className="design-choices design-layout">
      {Object.entries(layouts).map(([key,[name,Icon]])=>
        <button key={key} type="button" aria-pressed={theme.layout===key} onClick={()=>change({layout:key,compact:key==='compact'})}>
          <Icon size={17} aria-hidden="true"/>{name}
        </button>)}
    </div>
    <div className="design-row design-color-heading">
      <h4>Colors</h4>
      <button className="btn btn-text" type="button" aria-label="Reset colors"
        disabled={!Object.keys(colors).some(k=>theme[k])} onClick={()=>select(id)}><RotateCcw size={14}/>Reset</button>
    </div>
    <div className="design-colors">
      {Object.entries(colors).map(([key,name],i)=>key==='backgroundColor' && id==='transparent' ? null :
        <label key={key}>
          <input type="color" value={theme[key] ?? palettes[id][i+1]} onChange={e=>change({[key]:e.target.value})}/>{name}
        </label>)}
    </div>
    <label className="design-select">Font<select className="control" value={theme.font} onChange={e=>change({font:e.target.value})}>
      <option value="system">System</option><option value="rounded">Rounded</option><option value="mono">Mono</option>
    </select></label>
  </>;
}

function CatControls({theme,change}) {
  return <>
    <h4>Choose a companion</h4>
    <div className="design-choices design-cats">
      {Object.entries(cats).map(([key,[name,src]])=>
        <button key={key} type="button" aria-pressed={theme.mascot?key===theme.cat:key==='none'}
          onClick={()=>change(key==='none'?{mascot:false}:{mascot:true,cat:key})}>
          {src ? <img src={src} alt=""/> : <Ban size={42} aria-hidden="true"/>}{name}
        </button>)}
    </div>
    <label className="design-select">Viewer reactions<select className="control" value={theme.animation} disabled={!theme.mascot}
      onChange={e=>change({animation:e.target.value})}>
      {Object.entries(copy.animationOptions).map(([key,name])=><option key={key} value={key}>{name}</option>)}
    </select></label>
    <p className="ef-caption">The Lifter squats with you. Choose set celebrations in Alerts.</p>
  </>;
}

function ContentControls({theme,change}) {
  const showing = Object.keys(metrics).filter(key=>theme[key]);
  return <>
    <h4>Show on stream</h4>
    <div className="design-checks">
      {Object.entries(options).map(([key,name])=>{
        const disabled = (key==='rotate' && !theme.today) || (showing.length===1 && showing[0]===key);
        return <label key={key}>{name}<input type="checkbox" role="switch" checked={theme[key] && (key!=='rotate' || theme.today)}
          disabled={disabled} onChange={e=>change({[key]:e.target.checked})}/></label>;
      })}
    </div>
    <p className="ef-caption">Keep at least one of Squats owed, Today or Current set visible.</p>
  </>;
}

// The editor and both preview destinations share draft selections, undo and discard.
function useOverlayDesign({studio,overlay_animation:animation}) {
  const base = editorTheme(studio?.theme,animation);
  const [history,dispatch] = useReducer(designHistory,base,theme=>startDesign(theme,studio?.theme_saved===false));
  useEffect(()=>{
    dispatch({type:'refresh',theme:editorTheme(studio?.theme,animation)});
  },[studio?.theme,animation]);
  return {base,history,dispatch};
}

export function OverlayEditor({snapshot,busy,mutate,url,legacy}) {
  const [panel,setPanel] = useState('Style');
  const settingsRef = useRef(null);
  const {base,history,dispatch} = useOverlayDesign(snapshot);
  const [trial,setTrial] = useState(null);
  const [nextPreview] = useState(makeShuffle);
  useEffect(()=>{
    if (!trial || trial.local) return;
    // A mounted alert finishes six seconds after its image loads.
    const timer = setTimeout(()=>setTrial(null),trial.daydream ? daydreamMs + 3500 : 3200);
    return ()=>clearTimeout(timer);
  },[trial]);
  const {theme,past,future} = history;
  const dirty = !sameDesign(theme,base);
  const locked = !canApplyTheme(theme,snapshot.plan?.pro);
  const [failed,setFailed] = useState(false);
  const [saving,setSaving] = useState(false);
  function apply(type,next,continuous=false) {
    setFailed(false);
    dispatch({type,theme:next,continuous});
  }
  const change = (fields,continuous)=>apply('edit',{...theme,...fields},continuous);
  function testEvent(choice) {
    const shuffle = choice.kind==='sub' && theme.mascot && theme.peachyDaydream;
    const clip = shuffle ? nextPreview(theme.subAnimations) : null;
    const id = crypto.randomUUID();
    const onFinish = ()=>setTrial(current=>current?.id===id ? null : current);
    setTrial({...choice,id,clip,daydream:!!clip,onFinish});
  }
  async function save() {
    setSaving(true);
    const result = await mutate('/api/studio/theme',{theme});
    setSaving(false);
    if (result) apply('saved');
    else setFailed(true);
  }
  const tools = (
    <div className="design-tools">
      <button type="button" aria-label="Undo" title="Undo" disabled={!past.length} onClick={()=>apply('undo')}><Undo2 size={18}/></button>
      <button type="button" aria-label="Redo" title="Redo" disabled={!future.length} onClick={()=>apply('redo')}><Redo2 size={18}/></button>
    </div>
  );
  const actions = (
    <div className="design-actions">
      <span role="status" className="ef-caption">{saving?'Saving…':failed?'Save failed. Try again.':
        locked?<><LockKeyhole size={14}/>Pro preview only</>:dirty?'Unsaved changes':<><Check size={15}/>Saved</>}</span>
      <button className="btn btn-text" type="button" disabled={!dirty} onClick={()=>apply('discard',base)}>Discard</button>
      <button className="btn btn-primary" type="button" disabled={!dirty || locked} onClick={save}>Save changes</button>
    </div>
  );
  function openAlerts() {
    settingsRef.current.focus({preventScroll:true});
    settingsRef.current.scrollIntoView({block:'start'});
  }
  return <>
    <div className="overlay-designer">
      <OverlayStage {...{theme,snapshot,url,dirty,saving,testEvent}} trial={trial?.local ? null : trial}/>
      <fieldset className="design-fields" disabled={busy || saving} aria-label="Customize overlay">
        <div className="design-row">
          <h3>Customize</h3>
          {tools}
        </div>
        <div className="design-tabs" role="group" aria-label="Customize section">
          {Object.entries(panels).map(([name,Icon])=><button type="button" key={name} aria-pressed={name==='Alerts' ? undefined : panel===name}
            onClick={name==='Alerts' ? openAlerts : ()=>setPanel(name)}><Icon size={16} aria-hidden="true"/>{name}</button>)}
        </div>
        {panel==='Style' && <StyleControls {...{theme,change}} openBeta={snapshot.plan?.open_beta} select={key=>apply('edit',changePalette(theme,key))}/>}
        {panel==='Content' && <ContentControls {...{theme,change}}/>}
        {panel==='Pixel cat' && <CatControls {...{theme,change}}/>}
        {actions}
      </fieldset>
    </div>
    <AlertControls {...{theme,change,settingsRef,setTrial}} trial={trial?.local ? trial : null} busy={busy || saving}
      actions={<div className="alert-actions">{tools}{actions}</div>}
      manual={(url || legacy) && (group=>(
        <AnimationSender key={url} {...{busy,mutate,group}} theme={base} draft={theme}
          beforeOpen={()=>setTrial(null)}/>
      ))}/>
  </>;
}
