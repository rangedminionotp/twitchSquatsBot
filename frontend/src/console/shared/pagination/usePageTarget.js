import {useLayoutEffect, useRef} from 'react';

// The loading state can shrink the document. Scroll when the new rows have mounted.
export function usePageTarget(page) {
  const list = useRef(null);
  const requested = useRef(false);
  useLayoutEffect(()=>{
    if (!page || !requested.current) return;
    requested.current = false;
    list.current.scrollIntoView({block:'start',behavior:'instant'});
  },[page]);
  function requestPage() {
    requested.current = true;
    list.current.focus({preventScroll:true});
  }
  return {list,requestPage};
}
