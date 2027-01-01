import {useEffect, useState} from 'react';
import {deviceCalendar} from '../../shared/reports/activityCalendar.js';

export function useDeviceCalendar() {
  const [calendar,setCalendar] = useState(deviceCalendar);
  useEffect(()=>{
    function check() {
      if (document.hidden) return;
      const next = deviceCalendar();
      setCalendar(old=>old.timezone===next.timezone && old.day===next.day ? old : next);
    }
    // No network request unless the local day or device time zone changes.
    const timer = setInterval(check,60000);
    window.addEventListener('focus',check);
    document.addEventListener('visibilitychange',check);
    return ()=>{
      clearInterval(timer);
      window.removeEventListener('focus',check);
      document.removeEventListener('visibilitychange',check);
    };
  },[]);
  return calendar;
}
