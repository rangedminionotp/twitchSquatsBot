import {Chevron} from './Chevron.jsx';

export function YearPicker({years,year,onChange}) {
  const index = years.indexOf(year);
  return <div className="wrapped-year">
    <button type="button" aria-label="Previous year" disabled={index<0 || index===years.length-1}
      onClick={()=>onChange(years[index+1])}><Chevron right/></button>
    <select aria-label="Year" value={year} onChange={event=>onChange(Number(event.target.value))}>
      {(years.length ? years : [year]).map(value=><option key={value}>{value}</option>)}
    </select>
    <button type="button" aria-label="Next year" disabled={index<=0}
      onClick={()=>onChange(years[index-1])}><Chevron right/></button>
  </div>;
}
