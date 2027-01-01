import {memo, useLayoutEffect, useState} from 'react';
import {mascot} from '../../../../../static/cloud/mascot.js';
import {Artwork} from './Artwork.jsx';

// Each crop describes the same 56:44 slot in the artwork's own coordinates.
const poses = {
  added: {src:mascot.rankingTrophy, width:1448, crop:[188,145,1050,825]},
  forgiven: {src:mascot.rankingFeeder, width:1322, crop:[-108,0,1512,1188]},
  activity: {...mascot.rankingInspector, width:600, crop:[66,49,448,352], pixelated:true},
};

// Load each pose on first use. Keep its DOM node and hold the previous pose
// until the next one is ready, including when the user switches rapidly.
export const RankingCat = memo(function RankingCat({pose}) {
  const [ready,setReady] = useState({});
  const [shown,setShown] = useState(pose);
  useLayoutEffect(()=>{
    if (ready[pose]) setShown(pose);
  },[pose,ready]);
  return <span className="ranking-cat" aria-hidden="true">
    {Object.entries(poses).map(([name,asset])=>
      (name===pose || ready[name]) && <Artwork key={name} asset={asset} active={name===shown}
        onReady={()=>setReady(old=>({...old,[name]:true}))}/>)}
  </span>;
});
