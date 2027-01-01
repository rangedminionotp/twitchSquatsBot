export function Select({field,value,change,options}) {
  return <label className="st-inline">{field.label}<select className="control" value={value} onChange={e=>change(e.target.value)}>
    {Object.entries(options).map(([id,label])=><option key={id} value={id}>{label}</option>)}
  </select></label>;
}
