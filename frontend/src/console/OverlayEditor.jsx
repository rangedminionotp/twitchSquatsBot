import {useRef, useState} from 'react';
import {Columns2, Rows2, Minimize2, RotateCcw, Undo2, Redo2, Palette, ListChecks, Cat, Check, LockKeyhole, Ban, Bell} from 'lucide-react';
import {mascot} from '../../../static/cloud/mascot.js';
import copy from '../resourceProvider/CloudConsole.js';
import {OverlayStage,QuickEvents} from './OverlayStage.jsx';
import {AnimationSender} from './AnimationSender.jsx';
import {AlertControls} from './AlertControls.jsx';
import {changePalette, metrics, palettes, freePalettes, proPalettes} from './overlayDesign.js';

import {Navigator} from '../studio/Navigator.jsx';
import {Simulator} from '../studio/Simulator.jsx';
import {RuleEditor} from '../studio/RuleEditor.jsx';
import {LayerEditor} from '../studio/LayerEditor.jsx';
import {Library} from '../studio/Library.jsx';
import {TextField} from '../studio/Fields.jsx';
import {classicLayers,update,without,sorted} from '../studio/document.js';
import {useStudioPreview} from '../studio/useStudioPreview.js';
import {useStudioPublication} from '../studio/useStudioPublication.js';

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


export function OverlayEditor({snapshot,busy,mutate,url,legacy,loadRewards}) {
  const {studio}=snapshot;
  const {base, theme, past, future, dirty, stale, locked, failed, saving, apply, change, discardDraft, save}
    = useStudioPublication(snapshot, mutate);
  const [panel,setPanel]=useState('Style');
  const [selected,select]=useState('');
  const [active,setActive]=useState({});
  const [quantity,setQuantity]=useState(1);
  const settingsRef=useRef(null);
  const library=useRef(null);
  const defaults=useRef(null);
  const raw=theme.template;
  const doc=raw.classic?{...raw,layers:classicLayers(theme)}:raw;
  const {samples, setSamples, trial, setTrial, test, testEvent, stageTrial} = useStudioPreview(doc, theme, snapshot);
  const layer=doc.layers.find(x=>x.id===selected);
  const rule=doc.rules.find(x=>x.id===selected);
  const current=doc.rules.find(x=>x.id===active.id)??doc.rules[0];
  const tier=rule&&(rule.tiers.find(x=>x.id===active.tier)??sorted(rule.tiers)[0]);
  const patch=(fields,c)=>change({template:{...doc,...fields,classic:false}},c);
  const replace=(item,fields,c)=>patch({layers:update(doc.layers,item.id,fields)},c);
  function editRule(item,t=sorted(item.tiers)[0]) {
    select(item.id);setActive({id:item.id,tier:t.id});setQuantity(t.min);
  }
  function remove() {
    const {slotId}=rule.trigger;
    const bindings={...theme.bindings};
    delete bindings[slotId];
    change({bindings,template:{...raw,rules:without(raw.rules,rule.id),slots:without(raw.slots,slotId)}});
    select('');
  }
  function discard() {
    setTrial(null);
    select('');
    discardDraft();
  }
  const tools = (
    <div className="design-tools">
      <button type="button" aria-label="Undo" title="Undo" disabled={!past.length||busy||saving} onClick={()=>apply('undo')}><Undo2 size={18}/></button>
      <button type="button" aria-label="Redo" title="Redo" disabled={!future.length||busy||saving} onClick={()=>apply('redo')}><Redo2 size={18}/></button>
    </div>
  );
  const actions = (
    <div className="design-actions">
      <span role="status" className="ef-caption">{saving?'Saving…':stale?'Changed elsewhere. Save a copy or discard.':failed?'Could not apply. Your draft is safe.':
        locked?<><LockKeyhole size={14}/>Pro preview only</>:dirty?'Local draft':<><Check size={15}/>Saved</>}</span>
      <button className="btn btn-text" type="button" disabled={busy||saving||(!dirty&&!stale)} onClick={discard}>Discard</button>
      <button className="btn btn-primary" type="button" disabled={!dirty || locked || stale || busy || saving} onClick={save}>Save & apply</button>
    </div>
  );

  function openDefaults() {
    defaults.current.open=true;
    settingsRef.current.focus({preventScroll:true});
    defaults.current.scrollIntoView({block:'start'});
  }
  const disabled=busy||saving;
  const editor={samples,selected,select};
  return <>
    <div className="st-toolbar">
      {tools}
      <button type="button" className="btn btn-secondary" disabled={disabled} onClick={()=>library.current.showModal()}>Templates</button>
      {actions}
      {(url||legacy)&&<AnimationSender revision={studio.revision} key={url} {...{busy,mutate}} theme={base} draft={base} beforeOpen={()=>setTrial(null)}/>}
    </div>
    <Library dialog={library} {...{theme,mutate,busy,snapshot,locked}} choose={next=>{
      apply('edit',next);select('');setTrial(null);setSamples({});setActive({});setQuantity(1);
    }}/>
    <div className="overlay-designer studio-grid">
      <fieldset disabled={disabled} className="st-left">
        <Navigator {...{theme,doc,patch,replace,selected,select,change,editRule,openDefaults}} openLibrary={()=>library.current.showModal()}/>
      </fieldset>
      <div className="design-preview st-panel">
        <OverlayStage key={url} {...{editor,theme,snapshot,url,dirty,saving}} trial={stageTrial}/>
      </div>
      <fieldset className="design-fields st-panel" disabled={disabled} aria-label="Customize overlay">
        {layer?<LayerEditor key={layer.id} {...{doc,item:layer,patch,replace,select,samples,setSamples}}/>:
          rule?<RuleEditor key={rule.id} {...{theme,change,rule,selected:tier,test,remove,loadRewards}} select={t=>editRule(rule,t)}/>:
          <>
            <h3>Appearance</h3>
            <TextField label="Template name" value={raw.name} required onChange={name=>change({template:{...raw,name}})}/>
            {raw.classic&&<div className="design-tabs" role="group" aria-label="Customize section">
              {Object.entries(panels).map(([name,Icon])=><button type="button" key={name} aria-pressed={name==='Alerts' ? undefined : panel===name}
                onClick={name==='Alerts' ? openDefaults : ()=>setPanel(name)}><Icon size={16} aria-hidden="true"/>{name}</button>)}
            </div>}
            {(panel==='Style'||!raw.classic) && <StyleControls {...{theme,change}} openBeta={snapshot.plan?.open_beta} select={key=>apply('edit',changePalette(theme,key))}/>}
            {raw.classic&&panel==='Content' && <ContentControls {...{theme,change}}/>}
            {raw.classic&&panel==='Pixel cat' && <CatControls {...{theme,change}}/>}

            {!raw.classic&&<label className="design-select">Viewer reactions<select className="control" value={theme.animation}
              onChange={e=>change({animation:e.target.value})}>
              {Object.entries(copy.animationOptions).map(([key,name])=><option key={key} value={key}>{name}</option>)}
            </select></label>}
            <label className="st-inline">Alert sounds<input type="checkbox" role="switch" checked={theme.alertSounds}
              onChange={e=>change({alertSounds:e.target.checked})}/></label>
            {raw.classic&&<small>Editing a layer switches to a flexible layout. Undo restores the original.</small>}
          </>}
      </fieldset>
      <Simulator {...{doc,rule:current,quantity,setQuantity,choose:editRule,test,trial}}>
        <QuickEvents {...{snapshot,trial,testEvent}}/>
      </Simulator>
    </div>
    <details className="st-defaults" ref={defaults}>
      <summary>Default alerts & sound mixer</summary>
      <label className="st-inline">Use default alerts for events without a custom rule
        <input type="checkbox" role="switch" checked={raw.inheritAlerts} disabled={disabled}
          onChange={e=>change({template:{...raw,inheritAlerts:e.target.checked}})}/></label>
      <p>Custom rules take priority, including disabled rules. Send manually uses the saved settings.</p>
      <AlertControls {...{theme,change,settingsRef,setTrial}} trial={trial?.local?trial:null} busy={disabled}
        actions={<div className="alert-actions">{tools}{actions}</div>}/>
    </details>
  </>;
}
