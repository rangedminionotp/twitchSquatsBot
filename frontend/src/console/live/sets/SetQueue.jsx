import copy from '../../../resourceProvider/console/ConsoleView.js';

export function SetQueue({upcoming, current, cloud, busy, queue}) {
  function addQueuedSet(event) {
    event.preventDefault();
    const target = Number(new FormData(event.currentTarget).get('target'));
    queue('add', {target});
  }
  return <section className="queue-sidebar"><h3>{copy.queueTitle}{upcoming.length > 0 && <span className="badge">{upcoming.length}</span>}</h3>
    <div id="queueItems">{upcoming.length ? upcoming.map(item => <div className="queue-row" key={item.id}><div>{item.viewer}<small>{item.title}</small></div><strong>{item.target}{copy.targetSuffix}</strong></div>) : copy.queueEmpty}</div>
    {(!cloud || (current && !current.mode)) && <form className="url-row" onSubmit={addQueuedSet}><input className="control" name="target" aria-label={copy.setSize} type="number" min="1" max={cloud ? 500 : 100} defaultValue="10" required/><button className="btn btn-secondary" disabled={busy}>{cloud ? copy.startSet : copy.addSet}</button></form>}
  </section>;
}
