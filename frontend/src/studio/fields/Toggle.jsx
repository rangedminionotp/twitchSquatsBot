export function Toggle({field,value,change}) {
  return <label className="st-inline">{field.label}<input type="checkbox" role="switch" checked={value}
    onChange={e=>change(e.target.checked)}/></label>;
}
