export function Stats({p,read,names}) {
  return <div className="studio-stats">{p.values.map(key=><span key={key}>{names[key]} <strong>{read(key)??'—'}</strong></span>)}</div>;
}
