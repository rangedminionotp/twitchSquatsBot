import copy from '../../../resourceProvider/console/WorkspaceViews.js';

export function ActivityRows({entries, empty}) {
  return entries.length ? <ul>{entries.map((row, i) => <li key={`${row.when}-${row.title}-${i}`}><strong>{row.title}{copy.symbol2}{new Date(row.when).toLocaleTimeString()}</strong><p className="hint">{row.text}</p></li>)}</ul> : <p className="hint">{empty}</p>;
}
