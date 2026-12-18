import {useEffect, useReducer, useRef, useState} from 'react';
import {Columns2, Rows2, Minimize2, RotateCcw, Undo2, Redo2, Palette, ListChecks, Cat, Check, LockKeyhole, Ban, Play} from 'lucide-react';
import {mascot} from '../../../static/cloud/mascot.js';
import copy from '../resourceProvider/CloudConsole.js';
import {OverlayStage} from './OverlayStage.jsx';
import {alertMedia, daydreamMs, makeShuffle, subClips, stretcherSounds} from '../overlay/daydream.js';
import {previewChoices, stretcherTrial, changePalette, editorTheme, metrics, palettes, freePalettes, proPalettes,
  canApplyTheme, startDesign, designHistory, sameDesign} from './overlayDesign.js';

const layouts = {horizontal:['Horizontal',Columns2],vertical:['Vertical',Rows2],compact:['Compact',Minimize2]};
const cats = {classic:['Classic',mascot.resting],lift:['Lifter',mascot.lift.ready],radio:['Radio',mascot.radio.still],none:['None']};
const colors = {numberColor:'Number',textColor:'Text',backgroundColor:'Background'};
const options = {...metrics,rotate:'Rotate week & month',session:'Stream totals',leaders:'Supporters'};
const panels = {'Style':Palette,'Content':ListChecks,'Pixel cat':Cat};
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

function AlertVolume({label,field,theme,change,disabled}) {
  const drag = useRef(false);
  const end = ()=>{ drag.current = false; };
  return <label className="alert-volume">
    <span>{label}</span>
    <input type="range" min="0" max="100" value={theme[field]} disabled={disabled}
      aria-label={label} aria-valuetext={theme[field]+'%'}
      onPointerDown={()=>{ drag.current = 'start'; }} onPointerUp={end} onPointerCancel={end} onBlur={end}
      onChange={e=>{
        change({[field]:e.target.valueAsNumber},drag.current===true);
        if (drag.current) drag.current = true;
      }}/>
    <span aria-hidden="true">{theme[field]}%</span>
  </label>;
}

function CatControls({theme,change,previewDream,playing}) {
  const [clip,setClip] = useState('shuffle');
  const previewMedia = alertMedia(clip==='shuffle' ? Object.keys(subClips)[0] : clip,theme);
  const soundLabel = clip==='stretcher' ? stretcherSounds[theme.stretcherSound] : 'Sound on';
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
    <p className="ef-caption">The Lifter squats with you and celebrates completed sets.</p>
    <div className="design-checks">
      <label>Sub animations<input type="checkbox" role="switch" disabled={!theme.mascot}
        checked={theme.mascot && theme.peachyDaydream} onChange={e=>change({peachyDaydream:e.target.checked})}/></label>
    </div>
    <p className="ef-caption">{theme.mascot ?
      'Subs and resubs shuffle through four animations. A gift of 5 or more subs plays Stretcher.' :
      'Choose a companion to enable sub alerts.'}</p>
    <div className="design-checks">
      <label>Alert sounds<input type="checkbox" role="switch" checked={theme.alertSounds}
        onChange={e=>change({alertSounds:e.target.checked})}/></label>
    </div>
    <AlertVolume label="Subs & resubs" field="subVolume" {...{theme,change}} disabled={!theme.alertSounds}/>
    <label className="design-select">Stretcher sound<select className="control" value={theme.stretcherSound}
      onChange={e=>{
        setClip('stretcher');
        change({stretcherSound:e.target.value});
      }}>
      {Object.entries(stretcherSounds).map(([key,name])=><option key={key} value={key}>{name}</option>)}
    </select></label>
    <AlertVolume label="Stretcher" field="stretcherVolume" {...{theme,change}}
      disabled={!theme.alertSounds || theme.stretcherSound==='off'}/>
    <label className="design-select">Preview clip<select className="control" value={clip} onChange={e=>setClip(e.target.value)}>
      <option value="shuffle">Shuffle</option>
      {Object.entries(subClips).map(([key,name])=><option key={key} value={key}>{name}</option>)}
      <option value="stretcher">Stretcher · 5 gift subs</option>
    </select></label>
    <div className="design-row">
      <span className="ef-caption" role="status">{playing ? subClips[playing] ?? 'Stretcher' :
        '6 seconds · ' + (previewMedia.volume ? soundLabel : 'Silent')}</span>
      <button className="btn btn-secondary dream-preview" type="button" onClick={()=>previewDream(clip)}>
        <Play size={16} aria-hidden="true"/>Preview locally
      </button>
    </div>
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

export function OverlayEditor({snapshot,busy,mutate,url}) {
  const [panel,setPanel] = useState('Style');
  const stageRef = useRef(null);
  const [trial,setTrial] = useState(null);
  const [nextPreview] = useState(makeShuffle);
  useEffect(()=>{
    if (!trial) return;
    // A mounted alert finishes six seconds after its image loads.
    const timer = setTimeout(()=>setTrial(null),trial.daydream ? daydreamMs + 3500 : 3200);
    return ()=>clearTimeout(timer);
  },[trial]);
  const base = editorTheme(snapshot.studio.theme,snapshot.overlay_animation);
  const [history,dispatch] = useReducer(designHistory,base,theme=>startDesign(theme,snapshot.studio.theme_saved===false));
  const {theme,past,future} = history;
  const dirty = !sameDesign(theme,base);
  const locked = !canApplyTheme(theme,snapshot.plan?.pro);
  const [failed,setFailed] = useState(false);
  const [saving,setSaving] = useState(false);
  useEffect(()=>{
    dispatch({type:'refresh',theme:editorTheme(snapshot.studio.theme,snapshot.overlay_animation)});
  },[snapshot.studio.theme,snapshot.overlay_animation]);
  function apply(type,next,continuous=false) {
    setFailed(false);
    dispatch({type,theme:next,continuous});
  }
  const change = (fields,continuous)=>apply('edit',{...theme,...fields},continuous);
  function testEvent(choice, requested) {
    const shuffle = choice.kind==='sub' && theme.mascot && theme.peachyDaydream;
    const clip = requested==='shuffle' || (!requested && shuffle) ? nextPreview() : requested;
    const id = crypto.randomUUID();
    const onFinish = ()=>setTrial(current=>current?.id===id ? null : current);
    setTrial({...choice,id,clip,daydream:!!clip,onFinish});
    if (requested && stageRef.current.getBoundingClientRect().top < -80)
      stageRef.current.scrollIntoView({block:'center'});
  }
  async function save() {
    setSaving(true);
    const result = await mutate('/api/studio/theme',{theme});
    setSaving(false);
    if (result) apply('saved');
    else setFailed(true);
  }
  return <div className="overlay-designer">
    <OverlayStage {...{theme,snapshot,url,dirty,saving,trial,testEvent,stageRef}}/>
    <fieldset className="design-fields" disabled={busy || saving} aria-label="Customize overlay">
      <div className="design-row">
        <h3>Customize</h3>
        <div className="design-tools">
          <button type="button" aria-label="Undo" title="Undo" disabled={!past.length} onClick={()=>apply('undo')}><Undo2 size={18}/></button>
          <button type="button" aria-label="Redo" title="Redo" disabled={!future.length} onClick={()=>apply('redo')}><Redo2 size={18}/></button>
        </div>
      </div>
      <div className="design-tabs" role="group" aria-label="Customize section">
        {Object.entries(panels).map(([name,Icon])=><button type="button" key={name} aria-pressed={panel===name}
          onClick={()=>setPanel(name)}><Icon size={16} aria-hidden="true"/>{name}</button>)}
      </div>
      {panel==='Style' && <StyleControls {...{theme,change}} openBeta={snapshot.plan?.open_beta} select={key=>apply('edit',changePalette(theme,key))}/>}
      {panel==='Content' && <ContentControls {...{theme,change}}/>}
      {panel==='Pixel cat' && <CatControls {...{theme,change}} playing={trial?.clip} previewDream={clip=>{
        const choice = clip==='stretcher' ? stretcherTrial(snapshot.rules) :
          previewChoices(snapshot.rules).find(choice=>choice.kind==='sub');
        testEvent(choice,clip);
      }}/>}
      <div className="design-actions">
        <span role="status" className="ef-caption">{saving?'Saving…':failed?'Save failed. Try again.':
          locked?<><LockKeyhole size={14}/>Pro preview only</>:dirty?'Unsaved changes':<><Check size={15}/>Saved</>}</span>
        <button className="btn btn-text" type="button" disabled={!dirty} onClick={()=>apply('discard',base)}>Discard</button>
        <button className="btn btn-primary" type="button" disabled={!dirty || locked} onClick={save}>Save changes</button>
      </div>
    </fieldset>
  </div>;
}
