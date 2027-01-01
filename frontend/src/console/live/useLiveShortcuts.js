import {useEffect, useRef} from 'react';
import {consoleShortcuts} from '../../shared/navigation/navigation.js';

export function useLiveShortcuts(setFocus) {
  const startPause = useRef(null);
  const minus = useRef(null);
  const plus = useRef(null);
  useEffect(() => {
    function shortcut(event) {
      if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
          event.target.closest?.('input, select, textarea, button, a, summary, [contenteditable]')) return;
      switch (event.key.length === 1 ? event.key.toLowerCase() : event.key) {
        case consoleShortcuts.startPause:
          if (!startPause.current) return;
          startPause.current.click();
          break;
        case consoleShortcuts.undo: minus.current?.click(); break;
        case consoleShortcuts.add: plus.current?.click(); break;
        case consoleShortcuts.focus: setFocus(value => !value); break;
        case 'Escape': setFocus(false); break;
        default: return;
      }
      event.preventDefault();
    }
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, [setFocus]);
  return {startPause, minus, plus};
}
