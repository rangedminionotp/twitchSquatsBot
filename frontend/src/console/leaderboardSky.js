// Pixel landscape adapted from the supplied Exerfries leaderboard prototype.
// Paint the expensive layers once. Only the stars change between frames.
function landscape(ctx, feeders, random) {
  const sky = ctx.createLinearGradient(0,0,0,80);
  const colors = feeders ? ['#271c47','#743965','#df6367','#ffa279','#ffdda0']
    : ['#211646','#50277a','#a8509c','#f58798','#ffda94'];
  colors.forEach((color,i)=>sky.addColorStop(i/4,color));
  ctx.fillStyle = sky;
  ctx.fillRect(0,0,464,87);
  const halo = ctx.createRadialGradient(303,59,4,303,59,77);
  halo.addColorStop(0,'#ffda7d');
  halo.addColorStop(.27,'#ff947a99');
  halo.addColorStop(1,'#ff6a8300');
  ctx.fillStyle = halo;
  ctx.fillRect(220,0,170,87);
  for (let i=-14; i<=14; i++) {
    const w = Math.round(Math.sqrt(208-i*i));
    ctx.fillStyle = i<0 ? '#fff1ab' : '#ffcb88';
    ctx.fillRect(303-w,58+i,2*w,1);
  }
  for (const [x,y,w] of [[237,30,37],[306,35,28],[225,45,52],[418,24,40],[327,18,20],[135,22,26],[276,52,16]]) {
    ctx.fillStyle = '#ffbdc357';
    for (let i=0; i<w; i++) {
      const h = Math.max(1,Math.floor((Math.sin(i*.28)+1)*2.5*Math.sin(i/w*Math.PI)+random()));
      ctx.fillRect(x+i,y-h,1,h);
    }
    ctx.fillStyle = '#ffbfbb70';
    ctx.fillRect(x-5,y,w+10,1);
    ctx.fillRect(x+w+8,y,3,1);
  }
  /** @type {Array<[number[][],string,number]>} */
  const ridges = [
    [[[0,48],[176,50],[220,38],[247,54],[271,47],[304,64],[342,42],[392,51],[464,38]],'#753d79',0],
    [[[0,52],[204,59],[232,46],[258,56],[273,54],[303,69],[327,62],[359,49],[464,55]],'#503065',0],
    [[[0,51],[176,59],[223,54],[264,67],[302,72],[331,69],[371,61],[464,51]],'#35214f',5],
    [[[0,54],[161,51],[228,69],[276,79],[320,80],[351,73],[412,72],[464,55]],'#1b1435',12],
  ];
  for (const [points,color,tree] of ridges) {
    ctx.fillStyle = color;
    for (let i=1; i<points.length; i++) {
      const [x0,y0] = points[i-1], [x1,y1] = points[i];
      for (let x=x0; x<x1; x++) {
        const y = Math.round(y0+(x-x0)*(y1-y0)/(x1-x0)+Math.sin(x*.39)*.9+random()*1.7);
        ctx.fillRect(x,y,1,87-y);
        if (tree && random()<.25 && (x<265 || x>432 || tree<9)) {
          const h = Math.floor(2+random()*tree);
          for (let k=0; k<h; k++) {
            const a = Math.floor(k/4);
            ctx.fillRect(x-a,y-h+k,1+2*a,1);
          }
        }
      }
    }
  }
  ctx.fillRect(345,76,105,14);
}

export function mountLeaderboardSky(canvas, feeders) {
  const ctx = canvas.getContext('2d');
  const scene = canvas.cloneNode(false);
  const backdrop = scene.getContext('2d');
  if (!ctx || !backdrop) return;
  let seed = 48;
  const random = () => (seed = seed*16807%2147483647)/2147483647;
  landscape(backdrop,feeders,random);
  const stars = Array.from({length:62},()=>[Math.floor(145+random()*319),Math.floor(2+random()*38),random()*6.28]);
  function star(x,y,alpha,size,color) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fillRect(x-size,y,size*2+1,1);
    ctx.fillRect(x,y-size,1,size*2+1);
  }
  function draw(t) {
    ctx.globalAlpha = 1;
    ctx.drawImage(scene,0,0);
    stars.forEach(([x,y,phase],i)=>star(x,y,.58+.34*Math.sin(t*.0026+phase),i%10 ? 0 : 1,'#fff5ff'));
    for (const [x,y,phase] of [[353,30,0],[429,13,2],[332,58,4],[269,17,3]]) {
      const a = (1+Math.sin(t*.0034+phase))*.5;
      star(x,y,a,Math.round(a*2),'#ffde8b');
    }
    const u = (t%8000-1100)/970;
    if (u>0 && u<1) for (let k=0; k<=15; k++) {
      star(Math.round(337-u*80+k),Math.round(3+u*35-k*.43),(1-k/16)*Math.sin(u*Math.PI),0,'#fff1ce');
    }
  }
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let timer, visible = true;
  function sync() {
    clearInterval(timer);
    draw(reduce.matches ? 420 : performance.now());
    if (visible && !document.hidden && !reduce.matches) {
      timer = setInterval(()=>draw(performance.now()), 50);
    }
  }
  const observer = new IntersectionObserver(([entry])=>{visible=entry.isIntersecting; sync();});
  observer.observe(canvas);
  reduce.addEventListener('change',sync);
  document.addEventListener('visibilitychange',sync);
  sync();
  return ()=>{
    observer.disconnect();
    clearInterval(timer);
    reduce.removeEventListener('change',sync);
    document.removeEventListener('visibilitychange',sync);
  };
}
