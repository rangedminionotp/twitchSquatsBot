import {useId, useLayoutEffect} from 'react';
import {useFilterPopup} from '../../shared/useFilterPopup.js';
import {HistoryIcon as Icon} from '../../shared/reports/HistoryIcon.jsx';

const periods = [
  ['today','Today','sun'], ['week','This week','week'], ['last7','Last 7 days','calendar'],
  ['month','This month','month'], ['last30','Last 30 days','calendar'],
  ['year','This year','flag'], ['last365','Last 365 days','calendar'], ['all','All time','infinity'],
];

export function PeriodPicker({period, years=[], timezone, onChange}) {
  const id = useId();
  const {open,setOpen,picker,trigger,close} = useFilterPopup();
  const [,label,icon] = periods.find(([key])=>key===period) ?? [period,String(period),'calendar'];
  const available = typeof period==='number' && !years.includes(period) ? [period,...years] : years;
  useLayoutEffect(()=>{
    if (!open) return;
    const menu = picker.current.querySelector('[role=listbox]');
    menu.querySelector('[aria-selected=true]').focus({preventScroll:true});
    menu.scrollIntoView({block:'nearest'});
    document.activeElement.scrollIntoView({block:'nearest'});
  },[open]);

  function navigate(event) {
    if (event.key==='Escape' && open) return close();
    if (!['ArrowDown','ArrowUp','Home','End'].includes(event.key)) return;
    event.preventDefault();
    if (!open) return setOpen(true);
    const items = Array.from(picker.current.querySelectorAll('[role=option]'));
    const current = items.indexOf(event.target);
    const next = event.key==='Home' ? 0 : event.key==='End' ? items.length-1 :
      (current + (event.key==='ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next].focus();
  }

  function option(value,text,symbol) {
    return <button key={value} role="option" type="button" tabIndex={-1}
      aria-selected={period===value} className="event-option"
      onClick={()=>{close(); if (period!==value) onChange(value);}}>
      <Icon name={symbol}/>{text}{period===value && <Icon name="check"/>}
    </button>;
  }
  return <div ref={picker} className="ranking-period" onKeyDown={navigate}
    onBlur={event=>{if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);}}>
    <button type="button" ref={trigger} className="period-trigger" aria-label={'Leaderboard period, '+label}
      title={timezone}
      aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? id : undefined} onClick={()=>setOpen(!open)}>
      <Icon name={icon}/>{label}<Icon name="down"/>
    </button>
    {open && <div id={id} role="listbox" aria-label="Leaderboard period" className="period-options">
      {timezone && <div className="period-zone" role="presentation">{timezone.replaceAll('_',' ')}</div>}
      {periods.map(([key,text,symbol])=>option(key,text,symbol))}
      {available.length>0 && <div role="group" aria-label="By year">
        <div className="event-group-title" aria-hidden="true">By year</div>
        {available.map(year=>option(year,year,'calendar'))}
      </div>}
    </div>}
  </div>;
}
