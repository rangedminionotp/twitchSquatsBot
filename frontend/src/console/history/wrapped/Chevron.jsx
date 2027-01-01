export function Chevron({expanded, right = false}) {
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"
    fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={expanded ? 'M3 10l5-5 5 5' : right ? 'M6 3l5 5-5 5' : 'M3 6l5 5 5-5'}/>
  </svg>;
}
