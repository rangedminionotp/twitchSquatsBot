import {useState} from 'react';

function download(data,login) {
  const canvas = document.createElement('canvas');
  canvas.width=1080;
  canvas.height=1350;
  const ctx=canvas.getContext('2d');
  const bg=ctx.createLinearGradient(0,0,1080,1350);
  bg.addColorStop(0,'#331e53');
  bg.addColorStop(1,'#110e1b');
  ctx.fillStyle=bg;
  ctx.fillRect(0,0,1080,1350);
  function line(text,y,size,color='#faf7ff',x=80) {
    ctx.fillStyle=color;
    ctx.font='bold '+size+'px system-ui';
    ctx.fillText(String(text),x,y,920);
  }
  const lavender='#d3b5ff';
  line('EXERFRIES   /   '+data.year+' WRAPPED',120,36,lavender);
  line('@'+login,248,69);
  line(data.completed.toLocaleString(),482,165,lavender);
  line('squats completed',564,52);
  const max=Math.max(1,...data.months.map(m=>m.completed));
  data.months.forEach((m,i)=>{
    const height=Math.round(m.completed/max*240);
    ctx.fillStyle=m.completed===max?'#ffc35c':lavender;
    ctx.fillRect(80+i*78,914-height,56,Math.max(3,height));
    line(new Date(data.year,i,1).toLocaleString('en',{month:'short'}),964,24,lavender,84+i*78);
  });
  line(data.streams+' streams   ·   '+data.contributors+' contributors',1064,44);
  line('+'+data.added+' added   ·   '+data.forgiven+' forgiven',1148,44,lavender);
  line('Powered by your community',1270,32);
  const link=document.createElement('a');
  link.download='Exerfries-'+data.year+'.png';
  link.href=canvas.toDataURL('image/png');
  link.click();
}

export function Wrapped({login,busy,mutate}) {
  const current=new Date().getFullYear();
  const [year,setYear]=useState(current);
  const [report,setReport]=useState(null);
  const [open,setOpen]=useState(false);
  async function refresh(y) {
    setReport(null);
    const data=await mutate('/api/studio/history',{year:y});
    if(data) setReport(data);
  }
  return <details className="studio-tool wrapped" open={open} onToggle={e=>{
    setOpen(e.currentTarget.open);
    if(e.currentTarget.open) void refresh(year);
  }}>
    <summary>History &amp; Wrapped</summary>
    <div className="studio-line">
      <label>Year <select className="control" value={year} disabled={busy} onChange={e=>{
        const y=Number(e.target.value);
        setYear(y);
        void refresh(y);
      }}>{Array.from({length:current-1999},(_,i)=><option key={i}>{current-i}</option>)}</select></label>
      <button className="btn btn-text" disabled={busy} onClick={()=>refresh(year)}>Refresh</button>
      {report && <button className="btn btn-secondary" onClick={()=>download(report,login)}>Download Wrapped PNG</button>}
    </div>
    {report && <>
      <div className="wrapped-summary"><strong>{report.completed.toLocaleString()}</strong> squats completed
        <p>{report.streams} streams · {report.contributors} contributors · {report.timezone}</p>
      </div>
      <table><thead><tr><th>Month</th><th>Completed</th><th>Added</th><th>Forgiven</th></tr></thead>
        <tbody>{report.months.map((m,i)=><tr key={i}>
          <td>{new Date(year,i,1).toLocaleString('en',{month:'short'})}</td>
          <td>{m.completed}</td><td>+{m.added}</td><td>−{m.forgiven}</td>
        </tr>)}</tbody></table>
      {report.leaders.length>0 && <p>Top supporters · {report.leaders.map(p=>p.viewer+' +'+p.added).join(' · ')}</p>}
    </>}
  </details>;
}
