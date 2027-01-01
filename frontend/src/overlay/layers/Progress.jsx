export function Progress({p,read,state}) {
  const value=read(p.value),target=read(p.max);
  const ready=target>0 && value!=null;
  return <div className="studio-progress"><div>{p.label}{state?.challenge?.status==='paused' && ' · Paused'}
    <strong>{ready?value+' / '+target:'Not set'}</strong></div>
    {ready && <progress style={{height:p.height}} value={value} max={target} aria-label={p.label}/>}</div>;
}
