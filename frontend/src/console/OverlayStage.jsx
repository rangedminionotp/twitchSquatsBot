import {useEffect, useRef, useState} from 'react';
import {Star, Gem, Dumbbell, Utensils, Maximize, Minimize, Minus, Plus, Check, Copy, Braces, Scan} from 'lucide-react';
import {OverlayPreview} from './OverlayPreview.jsx';
import {previewChoices} from './overlayDesign.js';

const icons = {sub:Star,bits:Gem,fries:Utensils,rep:Dumbbell};
const backgrounds = ['Transparent','Dark','Light'];

function Configuration({theme}) {
  const [result,setResult] = useState('');
  const json = JSON.stringify(theme,null,2);
  useEffect(()=>{
    setResult('');
  },[json]);
  useEffect(()=>{
    if (!result) return;
    const timer = setTimeout(()=>setResult(''),2200);
    return ()=>clearTimeout(timer);
  },[result]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(json);
      setResult('Copied!');
    } catch {
      setResult('Select the JSON below to copy it manually.');
    }
  }
  return <details className="design-json">
    <summary><Braces size={17} aria-hidden="true"/>Configuration JSON</summary>
    <button className="btn btn-text" type="button" onClick={copy}>
      <Copy size={16} aria-hidden="true"/>Copy JSON
    </button>
    <span role="status" className="ef-caption">{result}</span>
    <pre tabIndex={0}>{json}</pre>
  </details>;
}

function PreviewCanvas({theme,snapshot,url,trial}) {
  const [background,setBackground] = useState('Transparent');
  const [full,setFull] = useState(false);
  const [fallback,setFallback] = useState(false);
  const [scale,setScale] = useState(null);
  const [fit,setFit] = useState(1);
  const canvas = useRef(null);
  const content = useRef(null);
  const dialog = useRef(null);
  const frameRoot = useRef(null);
  const expand = useRef(null);
  const zoom = scale ?? fit;
  useEffect(()=>{
    const sync = ()=>setFull(document.fullscreenElement===frameRoot.current);
    document.addEventListener('fullscreenchange',sync);
    return ()=>document.removeEventListener('fullscreenchange',sync);
  },[]);
  useEffect(()=>{
    if (fallback) dialog.current.showModal();
  },[fallback]);
  useEffect(()=>{
    const observer = new ResizeObserver(()=>{
      const box = canvas.current;
      const overlay = content.current;
      const available = Math.min((box.clientWidth-32)/overlay.offsetWidth,
        (box.clientHeight-32)/overlay.offsetHeight,full?2:1.35);
      setFit(Math.max(.25,Math.floor(available*100)/100));
    });
    observer.observe(canvas.current);
    observer.observe(content.current);
    return ()=>observer.disconnect();
  },[full,fallback]);
  async function toggleFull() {
    if (fallback) return dialog.current.close();
    if (full) return document.exitFullscreen();
    try {
      // Keep the same running overlay and SSE connection while expanding.
      await frameRoot.current.requestFullscreen();
    } catch {
      // Embedded browsers can disallow the Fullscreen API.
      setFallback(true);
      setFull(true);
    }
  }
  const frame = <>
    <div className="design-row">
      <h3>Preview</h3>
      <div className="design-tools" role="group" aria-label="Preview background">
        {backgrounds.map(name=><button type="button" key={name} aria-label={name+' background'} title={name+' background'}
          aria-pressed={background===name} onClick={()=>setBackground(name)}>
          <span data-surface={name}>{background===name && <Check size={15} aria-hidden="true"/>}</span>
        </button>)}
      </div>
    </div>
    <div className="design-stage" ref={canvas} data-surface={background}>
      <div className="design-zoom" ref={content} style={{zoom,width:theme.layout==='vertical'?260:360}}>
        <OverlayPreview url={url} snapshot={snapshot.overlay_preview} theme={theme} trial={trial}/>
      </div>
    </div>
    <div className="design-tools design-scale">
      <button type="button" aria-label="Zoom out" disabled={zoom<=.25} onClick={()=>setScale(Math.max(.25,zoom-.25))}><Minus size={16}/></button>
      <button type="button" aria-label="Actual size" title="Actual size" onClick={()=>setScale(1)}>{Math.round(zoom*100)}%</button>
      <button type="button" aria-label="Zoom in" disabled={zoom>=3} onClick={()=>setScale(Math.min(3,zoom+.25))}><Plus size={16}/></button>
      <button type="button" aria-label="Fit to preview" title="Fit to preview" onClick={()=>setScale(null)}><Scan size={17}/></button>
      <button type="button" ref={expand} aria-label={full?'Exit fullscreen':'Fullscreen preview'} onClick={toggleFull}>
        {full?<Minimize size={17}/>:<Maximize size={17}/>}
      </button>
    </div>
  </>;
  return <>
    <div ref={frameRoot} className="design-full">{!fallback && frame}</div>
    <dialog aria-label="Fullscreen preview" ref={dialog} className="design-full" onClose={()=>{
      setFull(false);
      setFallback(false);
      requestAnimationFrame(()=>expand.current?.focus());
    }}>
      {fallback && frame}
    </dialog>
  </>;
}

export function OverlayStage({theme,snapshot,url}) {
  const [trial,setTrial] = useState(null);
  useEffect(()=>{
    if (!trial) return;
    const timer = setTimeout(()=>setTrial(null),3200);
    return ()=>clearTimeout(timer);
  },[trial]);
  return <div className="design-preview">
    <PreviewCanvas {...{theme,snapshot,url,trial}}/>
    <div className="design-row"><h3>Test events</h3><span className="ef-caption">Local only</span></div>
    <div className="design-trials">
      {previewChoices(snapshot.rules).map(choice=>{
        const Icon = icons[choice.kind];
        return <button key={choice.kind} type="button" className="btn btn-secondary"
          aria-pressed={trial?.kind===choice.kind}
          onClick={()=>setTrial({...choice,id:crypto.randomUUID()})}>
          <Icon size={16} aria-hidden="true"/>{choice.label}
        </button>;
      })}
    </div>
    <p className="ef-caption" role="status">{trial && trial.kind!=='rep' && trial.delta==null ?
      'No matching rule. The preview count stays the same.' :
      'Test events only play here. Your stream and squats owed stay unchanged.'}</p>
    <Configuration theme={theme}/>
  </div>;
}
