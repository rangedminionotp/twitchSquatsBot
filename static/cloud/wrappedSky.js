// Shared by the interactive home demo and exported cards.
// Draw at one third of the export resolution so every landscape pixel stays crisp.
export function drawWrappedSky(ctx, {recap=false} = {}) {
  const sky = document.createElement('canvas');
  sky.width = 400;
  sky.height = 185;
  const c = sky.getContext('2d');
  let seed = 41;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  function rect(x,y,w,h,color) {
    c.fillStyle = color;
    c.fillRect(Math.floor(x),Math.floor(y),Math.ceil(w),Math.ceil(h));
  }
  const dusk = c.createLinearGradient(0,0,0,178);
  const colors = recap ? ['#271344','#482070','#852e86','#ef598b','#ffbc7b']
    : ['#392061','#653598','#b356ae','#ff9497','#ffcf91'];
  colors.forEach((color,i)=>dusk.addColorStop(i/4,color));
  rect(0,0,400,185,dusk);
  const glow = c.createRadialGradient(236,132,7,236,132,98);
  glow.addColorStop(0,'#ffcf83');
  glow.addColorStop(.3,'#ff779bcb');
  glow.addColorStop(1,'#e04ca000');
  rect(0,0,400,185,glow);
  for (let i=0;i<84;i++) rect(random()*400,random()*84,1,1,'#ffedff9c');
  for (const [x,y] of [[26,11],[93,6],[154,10],[208,16],[258,8],[316,29],[380,19],[362,55],[192,59]]) {
    rect(x-2,y,5,1,'#f8ccff');
    rect(x,y-2,1,5,'#f8ccff');
  }
  for (const [x,y,w] of [[-14,46,62],[150,62,62],[242,40,42],[342,38,85],
    [5,98,88],[172,80,54],[254,94,35],[366,83,52],[199,109,46],[316,110,73]]) {
    for (let i=0;i<w;i+=2) {
      const t = i/w;
      const h = Math.sin(t*Math.PI) * (1.5+Math.sin(t*10)**2*4+Math.max(0,1-Math.abs(.62-t)*5)*w*.14+random()*2);
      rect(x+i,y-h,2,h,y<55 ? '#b465db77' : '#9941a698');
      if (i%6) rect(x+i,y-1,2,1,y<55 ? '#dd94ff66' : '#ffb8acb0');
    }
    rect(x-4,y,w*.75,1,'#ffb1be66');
  }
  for (let y=-20;y<=20;y++) {
    const w = Math.round(Math.sqrt(400-y*y));
    if (y<0 || y%3) rect(236-w,133+y,w*2,1,y<0?'#ffe4a2':'#ffbf92');
  }
  function ridge(peaks, color, shade) {
    for (let i=1;i<peaks.length;i++) {
      const [left,a] = peaks[i-1], [right,b] = peaks[i];
      for (let x=left;x<right;x++) {
        const top = a+(b-a)*(x-left)/(right-left)+Math.sin(x*.38)*.75+random()*1.4;
        rect(x,top,1,186-top,color);
        if (shade && (b>a)===(x<236)) rect(x,top,1,1+random()*4,shade);
      }
    }
  }
  ridge([[0,111],[33,138],[70,119],[109,142],[143,132],[182,148],[224,133],[260,151],[333,116],[400,133]],'#9c4e99','#e67d9f');
  ridge([[0,139],[30,124],[83,153],[137,137],[172,159],[209,146],[243,125],[276,147],[318,135],[345,151],[400,115]],'#6b358b','#ae5aa8');
  ridge([[0,119],[61,155],[109,142],[160,165],[198,157],[225,167],[268,150],[311,158],[367,130],[400,125]],'#442467','#753781');
  rect(0,169,400,17,'#945096');
  for (let i=0;i<125;i++) rect(180+random()*61,169+random()*16,random()*17,1,'#ffbc9d96');
  ridge([[0,139],[48,158],[104,165],[135,172],[171,176],[201,186],[244,185],[267,174],[318,165],[353,161],[400,138]],'#291945');
  for (let x=0;x<400;x+=2+Math.floor(random()*4)) {
    const edge = Math.abs(x-210)/210;
    const y = 190-24*edge**2;
    const h = Math.floor(4+edge**3*(10+random()*26));
    rect(x,y-h,1,h+1,'#1b1235');
    for (let i=2;i<h;i++) {
      const r = Math.floor(i*.24*(.6+(i%5)/9));
      rect(x-r,y-h+i,2*r+1,1,'#1b1235');
    }
  }
  if (recap) {
    // Extend the lake into the foreground, with a ledge under the mascot.
    const lake = c.createLinearGradient(0,155,0,185);
    lake.addColorStop(0,'#52205e');
    lake.addColorStop(1,'#2d1649');
    rect(0,155,400,30,lake);
    for (let y=155; y<184; y++) {
      for (let i=0; i<18; i++) {
        rect(20+random()*300,y,random()*29,1,'#e465991f');
      }
      const x = 237-(y-155)*.5;
      rect(x-35*random(),y,28+random()*32,1,'#fe599a80');
      rect(x-15*random(),y,12+random()*16,1,'#ffad75c9');
    }
    ridge([[0,139],[30,152],[66,150],[91,162],[110,158],[139,164],[155,166],[179,181],[215,185]],'#301548');
    ridge([[219,183],[255,158],[273,151],[307,150],[353,149],[395,139],[400,139]],'#201334','#bc5797');
    for (let i=0;i<56;i++) {
      const x=random()*153;
      const y=159+Math.floor(x*.085);
      const h=Math.floor(5+random()**2*25*(1-x/154));
      rect(x,y-h,1,h+1,'#190f31');
      for (let j=2;j<h;j++) {
        const r=Math.floor(j*.22*(.6+(j%5)/8));
        rect(x-r,y-h+j,2*r+1,1,'#190f31');
      }
    }
    for (let i=0;i<65;i++) {
      const x=259+random()*138;
      const y=159-Math.min(10,(x-258)*.28)-Math.max(0,x-353)*.2;
      rect(x,y+random()*9,random()*12,1,'#96478f7f');
      rect(x,y+random()*2,random()*11,1,'#ffb78a9f');
    }
    const shade=c.createRadialGradient(44,37,67,44,37,197);
    shade.addColorStop(0,'#1d1032fa');
    shade.addColorStop(.48,'#211032b8');
    shade.addColorStop(1,'#230b3500');
    rect(0,0,400,185,shade);
  }
  const veil = c.createLinearGradient(0,0,238,0);
  veil.addColorStop(0,'#201038c9');
  veil.addColorStop(.64,'#2e134d8c');
  veil.addColorStop(1,'#2e134d00');
  if (!recap) rect(0,0,400,185,veil);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sky,0,0,1200,555);
}
