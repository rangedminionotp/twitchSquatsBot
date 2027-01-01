import {useEffect, useState} from 'react';
import {HistoryIcon as Icon} from '../../shared/reports/HistoryIcon.jsx';

export function CopyImage({blob}) {
  const [feedback, setFeedback] = useState('');
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(''), feedback==='copied' ? 2000 : 5000);
    return () => clearTimeout(timer);
  }, [feedback]);

  async function copy() {
    try {
      await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
      setFeedback('copied');
    } catch {
      setFeedback('failed');
    }
  }
  const copied = feedback==='copied';
  return <>
    <button type="button" className="btn btn-secondary recap-copy" onClick={copy} aria-live="polite">
      <Icon name={copied?'check':'copy'}/>{copied?'Copied!':'Copy image'}
    </button>
    {feedback==='failed' && <span role="alert">Can’t copy here. Use Download PNG instead.</span>}
  </>;
}
