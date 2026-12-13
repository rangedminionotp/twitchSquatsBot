import {useEffect, useState} from 'react';

export function useOverlayRotation(count, resetKey) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    setIndex(0);
    if (count < 2) return;
    const timer = setInterval(() => setIndex(index => (index + 1) % count), 10_000);
    return () => clearInterval(timer);
  }, [count, resetKey]);
  return count ? index % count : 0;
}
