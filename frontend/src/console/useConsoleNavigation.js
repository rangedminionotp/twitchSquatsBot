import {useEffect, useState} from 'react';
import {consoleSection, consoleSectionHref} from '../navigation.js';

export function useConsoleNavigation(base, sections) {
  const currentPage = () => {
    const section = consoleSection(location.hash);
    return !sections || Object.hasOwn(sections, section) ? section : 'live';
  };
  const [page, setPage] = useState(currentPage);
  useEffect(() => {
    const update = () => setPage(currentPage());
    window.addEventListener('hashchange', update);
    window.addEventListener('popstate', update);
    return () => {
      window.removeEventListener('hashchange', update);
      window.removeEventListener('popstate', update);
    };
  }, [sections]);
  return {page, navigate: section => {
    if (section === page) return;
    history.pushState(null, '', consoleSectionHref(section, base));
    setPage(section);
    window.scrollTo({top:0, behavior:'instant'});
  }};
}
