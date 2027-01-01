import {Columns2, Rows2, Minimize2, RotateCcw} from 'lucide-react';
import copy from '../../resourceProvider/console/CloudConsole.js';
import {palettes, freePalettes, proPalettes} from '../../shared/overlay/overlayDesign.js';

const layouts = {horizontal:['Horizontal',Columns2],vertical:['Vertical',Rows2],compact:['Compact',Minimize2]};

const colors = {numberColor:'Number',textColor:'Text',backgroundColor:'Background'};

const themes = ['sunset',...freePalettes.filter(key=>key!=='sunset'),...proPalettes];

export function StyleControls({theme,change,select,openBeta}) {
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
