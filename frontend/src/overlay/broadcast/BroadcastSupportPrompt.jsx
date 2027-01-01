import copy from '../../resourceProvider/overlay/BroadcastSupportPrompt.js';
const supportTypes = [
  [copy.subscriptionLabel, 'M5 0h2v3h5v2h-2v2H8v2h1v3H7v-2H5v2H3V9h1V7H2V5H0V3h5z'],
  [copy.giftLabel, 'M2 1h3v2h2V1h3v3h2v3H7V4H5v3H0V4h2zm2 1v2h1V2zm3 0v2h1V2zM1 8h4v4H1zm6 0h4v4H7z'],
  [copy.bitsLabel, 'M5 0h2v2h2v2h2v2H7V2H5v4H1V4h2V2h2zM1 7h3v1h2v4H5v-2H3V9H1zm6 1h2V7h2v2H9v1H7z'],
];
const donation = [copy.donationLabel, 'M2 0h8v1h2v10h-2v1H2v-1H0V1h2zM5 2v1H3v4h4v1H3v1h2v1h2V9h2V5H5V4h4V3H7V2z'];

export function BroadcastSupportPrompt({showDonations = true}) {
  const actions = showDonations ? [...supportTypes, donation] : supportTypes;
  return <div className="broadcast-support-prompt">
    <strong>{copy.title}</strong>
    <ul>{actions.map(([label, path]) => <li key={label}>
      <svg viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true"><path d={path} fillRule="evenodd"/></svg>
      {label}
    </li>)}</ul>
  </div>;
}
