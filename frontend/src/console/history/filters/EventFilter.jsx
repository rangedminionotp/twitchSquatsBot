import {useEffect, useRef} from 'react';
import {useFilterPopup} from '../../shared/useFilterPopup.js';
import {HistoryIcon as Icon} from '../../shared/reports/HistoryIcon.jsx';
import {eventGroups, eventOptions} from './eventFilters.js';

export function EventFilter({value,onChange}) {
  const selected = value.length === 1 && eventOptions.find(([key])=>key===value[0]);
  const label = selected ? selected[1] : value.length ? value.length+' selected' : 'All events';
  const {open,setOpen,picker,trigger,close} = useFilterPopup();
  const menu = useRef(null);
  useEffect(()=>{
    if (open) menu.current.scrollIntoView({block:'nearest'});
  },[open]);
  function toggle(key) {
    onChange(value.includes(key) ? value.filter(k=>k!==key) : [...value,key]);
  }
  function navigate(event) {
    if (event.key==='Escape') return close();
    if (!['ArrowDown','ArrowUp','Home','End'].includes(event.key)) return;
    event.preventDefault();
    if (!open) return setOpen(true);
    const options = Array.from(picker.current.querySelectorAll('.event-option'));
    const index = options.indexOf(event.target);
    const next = event.key==='Home' ? 0 : event.key==='End' ? options.length-1 :
      event.key==='ArrowDown' ? (index+1)%options.length : index<=0 ? options.length-1 : index-1;
    options[next].focus();
  }
  return <div ref={picker} className="event-kind" onKeyDown={navigate}
    onBlur={e=>{if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);}}>
    <button type="button" className="control" ref={trigger} aria-expanded={open}
      aria-label={'Activity type, '+label} title={label} onClick={()=>setOpen(!open)}>
      <Icon name={selected ? selected[2] : 'filters'}/><span>{label}</span><Icon name="down"/>
    </button>
    {open && <div className="event-options" role="group" aria-label="Activity type" ref={menu}>
      <button type="button" className="event-option" aria-pressed={!value.length}
        onClick={()=>onChange([])}>
        <Icon name="filters"/>All events{!value.length && <Icon name="check"/>}
      </button>
      {eventGroups.map(group=><div key={group.label} role="group" aria-label={group.label}>
        <div className="event-group-title">{group.label}</div>
        {group.options.map(([key,text,icon])=><button key={key} type="button" className="event-option"
          aria-pressed={value.includes(key)} onClick={()=>toggle(key)}>
          <Icon name={icon}/>{text}
          <span className="event-check">{value.includes(key) && <Icon name="check"/>}</span>
        </button>)}
      </div>)}
      <div className="event-footer"><button type="button" className="btn btn-secondary" onClick={close}>Done</button></div>
    </div>}
  </div>;
}
