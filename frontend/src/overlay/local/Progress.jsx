export function Progress({percent}) {
  return <div className="bar"><div className="fill" style={{width:`${percent}%`}}/></div>;
}
