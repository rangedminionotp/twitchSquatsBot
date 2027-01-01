import {drawWrappedSky} from '../../../../../static/cloud/wrappedSky.js';

const cream = '#fff8eb';
const lilac = '#ddbeff';
const gold = '#ffcf4b';
const count = n => n == null ? '—' : n.toLocaleString('en-US');

// Six-pixel-wide bitmap lettering for the fixed heading only.
const letters = {
  S:[31,48,48,30,3,3,62], T:[63,63,12,12,12,12,12], R:[62,51,51,62,60,54,51],
  E:[63,48,48,62,48,48,63], A:[30,51,51,63,51,51,51], M:[51,63,63,63,51,51,51],
  C:[31,48,48,48,48,48,31], P:[62,51,51,62,48,48,48],
};

function heading(ctx) {
  ctx.fillStyle = gold;
  let x = 50;
  for (const letter of 'STREAM RECAP') {
    letters[letter]?.forEach((row,y)=>{
      for (let bit=0; bit<6; bit++) {
        if (row & (32 >> bit)) ctx.fillRect(x+bit*5,45+y*5,5,5);
      }
    });
    x += letter===' ' ? 24 : 35;
  }
  ctx.fill(new Path2D('M474 48l4 10 10 4-10 4-4 10-4-10-10-4 10-4Z'));
}

export function drawRecap(canvas, report, login, cat, logo) {
  const ctx = canvas.getContext('2d');
  ctx.save();
  drawWrappedSky(ctx, {recap:true});
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(cat,742,99,440,385);
  heading(ctx);

  function text(value,x,y,size,weight,color,maxWidth) {
    ctx.font = weight+' '+size+'px "DM Sans", system-ui, sans-serif';
    ctx.fillStyle = color;
    ctx.fillText(value,x,y,maxWidth);
  }
  text(report.date,503,76,39,850,lilac,350);
  const completed = count(report.completed);
  const size = completed.length <= 2 ? 258 : completed.length <= 3 ? 193 : 144;
  ctx.font = '1000 '+size+'px "DM Sans", system-ui, sans-serif';
  const width = Math.min(345,ctx.measureText(completed).width);
  const left = 44 + width + 18;
  ctx.shadowColor = '#762872';
  ctx.shadowOffsetX = 6;
  ctx.shadowOffsetY = 9;
  text(completed,40,219+size*.35,size,1000,cream,width);
  ctx.shadowColor = 'transparent';
  ctx.shadowOffsetX = ctx.shadowOffsetY = 0;
  const labelSize = Math.min(88,(706-left)/5.15);
  text(report.completed===1?'squat':'squats',left,214-labelSize*.22,labelSize,950,cream,706-left);
  text('completed',left,214+labelSize*.77,labelSize,950,cream,706-left);

  ctx.fillStyle = lilac;
  ctx.fill(new Path2D('M69 345l15 15-15 15-15-15Z'));
  text(count(report.added)+' added',97,373,37,850,lilac,195);
  ctx.fillStyle = '#a570cd';
  ctx.fillRect(311,344,3,33);
  ctx.fillStyle = gold;
  ctx.fill(new Path2D('M347 345h5v12h3v-16h5v16h4v-12h5v12h3v-8h5l-5 25h-24l-5-25h4Z'));
  text(count(report.forgiven)+' forgiven',393,373,37,850,cream,306);

  ctx.fillStyle = '#251033';
  ctx.fillRect(0,542,1200,94);
  ctx.fillStyle = '#c898ff';
  ctx.fillRect(0,542,1200,4);
  ctx.fill(new Path2D('M41 566h39v31l-11 11H57l-8 7v-7H37v-34Z M45 571v28h9v6l6-6h9l6-6v-22Z M55 578h4v12h-4Z M65 578h4v12h-4Z'),'evenodd');
  text('@'+login,97,600,38,850,'#fffaff',772);
  if (logo) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(logo,920,548,244,82);
  } else {
    text('Exerfries',930,603,43,950,lilac,228);
  }
  ctx.restore();
}
