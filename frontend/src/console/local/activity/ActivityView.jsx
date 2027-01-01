import copy from '../../../resourceProvider/console/WorkspaceViews.js';
import {ActivityRows} from './ActivityRows.jsx';

export function ActivityView({counters, events, error, loading}) {
  return <section className="card" aria-labelledby="activity-title">
    <h1 id="activity-title">{copy.activity}</h1>
    {error && <p role="status">{error}</p>}
    {loading ? <p role="status">{copy.loadingActivity}</p> : <>
      <h2>{copy.counterActivity}</h2><ActivityRows entries={counters} empty={copy.emptyCounters}/>
      <h2>{copy.supportEvents}</h2><ActivityRows entries={events} empty={copy.emptySupport}/>
    </>}
  </section>;
}
