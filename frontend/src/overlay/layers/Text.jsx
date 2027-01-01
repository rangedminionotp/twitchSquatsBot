export function Text({p}) {
  return <div style={{textAlign:p.align,fontSize:p.size}}>{p.text}</div>;
}
