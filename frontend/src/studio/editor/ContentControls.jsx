import {metrics} from '../../shared/overlay/overlayDesign.js';

const options = {...metrics,rotate:'Rotate week & month',session:'Stream totals',leaders:'Supporters'};

export function ContentControls({theme,change}) {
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
