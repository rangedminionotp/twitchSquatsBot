import {useEffect, useState} from 'react';
import {canonicalDashboardHref, cloudLinks, consoleSection, consoleSectionHref, dashboardSection} from '../../shared/navigation/navigation.js';

export function useConsoleNavigation(base, sections) {
  const cloud = base === cloudLinks.console;
  const currentPage = () => cloud ? dashboardSection(location) : consoleSection(location.hash, sections);
  const [page, setPage] = useState(currentPage);
  const [entry, setEntry] = useState(0);
  useEffect(() => {
    function update() {
      const section = currentPage();
      if (cloud) {
        const canonical = canonicalDashboardHref(location);
        if (canonical && location.pathname + location.search + location.hash !== canonical) {
          history.replaceState(history.state,'',canonical);
        }
      }
      setPage(section);
    }
    function restore() {
      update();
      // Reload the filters from this entry even when only the query changed.
      if (cloud) setEntry(id=>id+1);
    }
    update();
    window.addEventListener('hashchange', update);
    window.addEventListener('popstate', restore);
    return () => {
      window.removeEventListener('hashchange', update);
      window.removeEventListener('popstate', restore);
    };
  }, [base, sections]);
  return {page, entry, navigate: (section, state = null, search = '') => {
    const url = consoleSectionHref(section, base, search);
    const review = cloud && section==='history' && search.startsWith('?review=');
    if (section === page && !review) return;
    if (review && url===location.pathname+location.search) history.replaceState(state,'',url);
    else history.pushState(state, '', url);
    if (review) setEntry(id=>id+1);
    setPage(section);
    window.scrollTo({top:0, behavior:'instant'});
  }};
}

// One Back step per filter choice or search edit, not per keystroke.
export function updateQuery(search, {typing=false, replace=false}={}) {
  if (search === location.search) return;
  const previous = history.state ?? {};
  const replaceEntry = replace || (typing && previous.typing);
  const state = {...previous, typing, reviewScroll:0, rankingScroll:0,
    filterSteps:(previous.filterSteps || 0) + (replaceEntry ? 0 : 1)};
  const url = location.pathname + search + location.hash;
  if (replaceEntry) history.replaceState(state,'',url);
  else history.pushState(state,'',url);
}

export function endSearchEdit() {
  if (history.state?.typing) history.replaceState({...history.state,typing:false},'');
}

export function backToSource() {
  history.go(-1 - (history.state?.filterSteps || 0));
}
