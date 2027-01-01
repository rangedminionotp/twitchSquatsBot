import {useImperativeHandle,useRef,useState} from 'react';
import {X,Trash2} from 'lucide-react';
import {preset,portable,uid} from '../model/document.js';
import {importDesign} from '../../shared/overlay/validation.js';
import {presets,themes} from '../../shared/overlay/catalog.js';
import {CloudOverlayView} from '../../overlay/cloud/CloudOverlayView.jsx';
import {TextField} from '../fields/TextField.jsx';

export function Library({dialog:handle,theme,mutate,choose,busy,snapshot,locked}) {
  const dialog=useRef(null);
  const [open,setOpen]=useState(false);
  const [copies,setCopies]=useState([]);
  const [note,setNote]=useState('');
  const [name,setName]=useState('');
  const [starters]=useState(()=>Object.keys(presets).map(presetKey=>preset(presetKey)));
  const file=useRef(null);
  const source=snapshot.user;
  const refresh=async()=>{
    const result=await mutate('/api/studio/library',{});
    if(result)setCopies(result.copies);
    else setNote('Could not load saved copies.');
  };
  useImperativeHandle(handle,()=>({
    showModal() {
      setOpen(true);
      setName(theme.template.name);
      setNote('');
      dialog.current.showModal();
      void refresh();
    }
  }));
  function openTemplate(value) {
    try {
      const next=importDesign(JSON.stringify(value));
      next.template.id=uid();
      choose(next);dialog.current.close();
    } catch(e) {setNote(e.message);}
  }
  function download() {
    const url=URL.createObjectURL(new Blob([JSON.stringify(portable(theme))],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='Exerfries-template.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async function copy() {
    const data=portable(theme);data.template.name=name.trim();data.template.id=uid();
    const result=await mutate('/api/studio/copy',{theme:data});
    if(result) {await refresh();setNote('Copy saved. Your live overlay is unchanged.');}
    else setNote('Unable to save. Check access and your library limit of 12 copies.');
  }
  return <dialog ref={dialog} className="st-library" aria-label="Templates"
    onClose={()=>setOpen(false)}>
    <div className="st-inline"><h3>Templates</h3><button type="button" aria-label="Close templates" onClick={()=>dialog.current.close()}><X/></button></div>
    <p>Opening a template replaces your draft. You can undo it. Reconnect Twitch rewards after importing or opening a copy.</p>
    <div className="st-library-grid">
      {open&&starters.map(item=><button type="button" key={item.template.id} onClick={()=>openTemplate(portable(item))}>
        <div className="st-thumb" inert aria-hidden="true">
          {item.template.layers.length?<CloudOverlayView embedded draft={item} state={{owed:source.owed,lifetime:source.lifetime,
            challenge:snapshot.challenge,completed_periods:{today:snapshot.daily_reps?.completed}}}/>:<span>+</span>}
        </div>
        {item.template.name}{themes[item.palette].pro?' · Pro':''}
      </button>)}
    </div>
    <h4>My templates</h4>
    {copies.map(({key,theme:t})=><div key={key} className="st-inline">
      <button type="button" onClick={()=>openTemplate(t)}>{t.template.name}</button>
      <button type="button" disabled={busy} aria-label={'Delete copy '+t.template.name} onClick={async()=>{
        if(window.confirm('Remove this saved copy? Your live overlay will stay unchanged.')){
          await mutate('/api/studio/remove-copy',{key});await refresh();
        }
      }}><Trash2 size={16}/></button>
    </div>)}
    <TextField label="Copy name" value={name} onChange={setName}/>
    <div className="st-choice">
      <button type="button" className="btn btn-primary" disabled={busy||locked||!name.trim()} onClick={copy}>Save a copy</button>
      <button type="button" onClick={download}>Export template</button>
      <button type="button" onClick={()=>file.current.click()}>Import template</button>
      <input hidden ref={file} type="file" accept=".json" onChange={async e=>{
        const f=e.target.files[0];e.target.value='';
        if(!f)return;
        try {
          if(f.size>49152)throw Error('Template too large.');
          openTemplate(portable(importDesign(await f.text())));
        } catch {setNote('Cannot open this template. Check the file and version.');}
      }}/>
    </div>
    <div role="status">{note}</div>
  </dialog>;
}
