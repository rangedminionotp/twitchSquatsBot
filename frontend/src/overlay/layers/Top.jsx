import {RotatingSupporters} from '../supporters/RotatingSupporters.jsx';

export function Top({p,state,data}) {
  const limit=rows=>rows?.slice(0,p.limit);
  return <div data-contributions={p.values}><RotatingSupporters supporters={limit(state?.supporters)}
    latest={state?.latest_supporter} live={data.live}
    periods={{weekly:limit(state?.supporter_periods?.weekly),monthly:limit(state?.supporter_periods?.monthly)}}/></div>;
}
