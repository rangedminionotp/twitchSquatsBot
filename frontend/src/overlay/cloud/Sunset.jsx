import {useEffect, useRef} from 'react';
import {drawWrappedSky} from '../../../../static/cloud/wrappedSky.js';

export function Sunset() {
  const canvas = useRef(null);
  useEffect(()=>{drawWrappedSky(canvas.current.getContext('2d'));},[]);
  return <canvas ref={canvas} width="1200" height="555" className="cloud-sunset" aria-hidden="true"/>;
}
