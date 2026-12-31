import {useCallback, useEffect, useRef, useState} from 'react';
import {createViewer} from './controller.js';
import {viewerData} from './data.js';

export function useViewer() {
  const video = useRef(null);
  const canvas = useRef(null);
  const controller = useRef(null);
  const [device, setDevice] = useState('');
  const [state, setState] = useState({mode:'idle', devices:[], status:'Loading community challenge…'});
  useEffect(() => {
    const instance = createViewer(video.current, canvas.current, setState);
    controller.current = instance;
    return () => { controller.current = null; instance.dispose(); };
  }, []);
  const invoke = useCallback((action, ...args) => controller.current?.[action](...args), []);
  return {data:viewerData(state), video, canvas, device, setDevice, invoke};
}
