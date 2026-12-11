function Brand() {
  return <div className="brand-mark"><span className="mark"><svg className="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M3 12h4l3-8 4 16 3-8h4"/></svg></span><div><h1>Squat Capture</h1><div className="eyebrow">EVERY REP COUNTS</div></div></div>;
}

function Progress({percent}) {
  return <div className="bar"><div className="fill" style={{width:`${percent}%`}}/></div>;
}

export function OverlayView({data}) {
  return <main className="overlay visible" data-state={data.status} aria-label="Squat Capture live stats">
    <div className="top-row"><Brand/><div className={`lock-pill${data.status === 'complete' ? ' complete' : ''}`}>{data.pill}</div></div>
    <div className="totals">
      <div className="total"><div className="total-label"><svg className="icon" aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>Owed</div><strong>{data.owed}</strong><small>overall remaining</small></div>
      <div className="total done"><div className="total-label"><svg className="icon" aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>Completed</div><strong>{data.completed}</strong><small>{data.session}</small></div>
    </div>
    <div className="challenge"><div className="count-row"><div className="count-group"><div className="count">{data.count}</div><div className="target">/ {data.target} reps</div></div><div className="target">{data.percent}%</div></div><Progress percent={data.percent}/><p className="message">{data.message}</p></div>
    <div className="footer"><span>{data.viewer}</span><span>{data.footer}</span></div>
  </main>;
}

export function RefreshOverlayView({data}) {
  return <main className="overlay visible">
    <div className="top"><div><div className="eyebrow">Live Redeem Challenge</div><h1>Squat Lock</h1></div><div className={`pill${data.status === 'complete' ? ' complete' : ''}`}>{data.pill}</div></div>
    <p className="message">{data.message}</p>
    <div className="count-row"><div><div className="count">{data.count}</div><div className="target">of {data.target} squats</div></div><div className="target">{data.percent}%</div></div>
    <Progress percent={data.percent}/><div className="footer"><span>{data.viewer}</span><span>{data.footer}</span></div>
  </main>;
}

export function CloudOverlayView({data, challenge, message}) {
  return <main className="cloud-counter">
    <img src="/static/control/squat-cat-original.svg" alt=""/>
    <div><h1>Squats owed</h1><strong className="cloud-debt">{data.owed}</strong>
      {data.completed !== '—' && <p>{data.stream} · {data.completed} completed</p>}
      {challenge && <div className="cloud-set"><p>{challenge.status === 'paused' ? 'Paused' : 'This set'} · {challenge.done} / {challenge.target}</p>
        <progress value={challenge.done} max={challenge.target} aria-label="Current set progress"/></div>}
      {message && <p role="status">{message}</p>}
    </div>
  </main>;
}
