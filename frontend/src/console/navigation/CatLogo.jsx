export function CatLogo({cloud}) {
  if (cloud) return <img className="brand-mascot exerfries-brand-mascot" src="/assets/exerfries-logo-4193250a61.webp" alt=""/>;
  const rows = ['..##............##..','..#B#..........#B#..','..#BP#........#PB#..','..#BPP########PPB#..','..#BBBBBBBBBBBBBB#..','.#BBBBBBBBBBBBBBBB#.','.#BBBBBBBBBBBBBBBB#.','#BBBBYYBBBBBBYYBBBB#','#BBBBYYBBBBBBYYBBBB#','#BppBBBBBBBBBBBBppB#','#BBBBBBB#BB#BBBBBBB#','.#BBBBBBBwwBBBBBBB#.','..#BBBBBBBBBBBBBB#..','...##############...'];
  const colors = {'#':'#111016', B:'#25242e', P:'#b6a0ff', Y:'#ffca73', p:'#ff9daf', w:'#fff3cc'};
  return <svg className="brand-mascot" viewBox="0 0 24 24" shapeRendering="crispEdges" aria-hidden="true">
    <rect width="24" height="24" fill="#b6a0ff"/>
    {rows.flatMap((row, y) => Array.from(row, (pixel, x) => colors[pixel] && <rect key={`${x}-${y}`} x={x + 2} y={y + 5} width="1" height="1" fill={colors[pixel]}/>))}
  </svg>;
}
