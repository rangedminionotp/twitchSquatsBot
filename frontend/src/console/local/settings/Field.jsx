export function Field({name, label, data, ...props}) {
  return <label className="field">{label}<input className="control" name={name} defaultValue={props.type === 'password' ? '' : data[name] ?? ''} {...props}/></label>;
}
