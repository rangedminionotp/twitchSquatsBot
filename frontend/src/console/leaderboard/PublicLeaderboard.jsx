import {publicRanking} from '../../../../static/cloud/api.js';
import {useCallback, useEffect, useState} from 'react';
import {Leaderboard} from './Leaderboard.jsx';

export function PublicLeaderboard({endpoint}) {
  const [entry,setEntry] = useState(0);
  useEffect(()=>{
    const restore = ()=>setEntry(id=>id+1);
    window.addEventListener('popstate',restore);
    return ()=>window.removeEventListener('popstate',restore);
  },[]);
  const load = useCallback((filters,signal,snapshot) => publicRanking(endpoint,filters,signal,snapshot), [endpoint]);
  return <div className="react-console public-board">
    <Leaderboard key={entry} load={load} shared/>
  </div>;
}
