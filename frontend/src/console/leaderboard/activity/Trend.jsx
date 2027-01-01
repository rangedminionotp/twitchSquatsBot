import {useId} from 'react';
import {trendPath} from './boardActivity.js';

export function Trend({values}) {
  const id = useId();
  const path = trendPath(values);
  if (!path) return null;
  return <svg className="board-trend" aria-hidden="true" viewBox="0 0 96 36" preserveAspectRatio="none">
    <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
      <stop stopColor="currentColor" stopOpacity=".32"/>
      <stop offset="1" stopColor="currentColor" stopOpacity="0"/>
    </linearGradient></defs>
    <path d={path+' L96 36 H0Z'} fill={'url(#'+id+')'}/>
    <path d={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
  </svg>;
}
