export function Color({field,value,change}) {
  return <label className="st-inline">{field.label}<input type="color" value={value} onChange={e=>change(e.target.value)}/></label>;
}
