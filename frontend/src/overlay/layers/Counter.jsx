export function Counter({p,read,names}) {
  const n=read(p.source);
  return <><div className="cloud-label">{p.label||names[p.source]}</div>
    <strong className="cloud-debt" style={{fontSize:p.size}}>{n==null?'—':p.group?n.toLocaleString('en-US'):n}</strong></>;
}
