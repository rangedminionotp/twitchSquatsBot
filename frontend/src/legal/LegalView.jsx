import copy from '../resourceProvider/pages/LegalView.js';
import {viewerLinks} from '../shared/navigation/navigation.js';
import {Privacy} from './Privacy.jsx';
import {Rules} from './Rules.jsx';

export function LegalView({page}) {
  return <><header className="topbar"><a className="brand" href={viewerLinks.viewer}><span className="brand-mark">{copy.brandIcon}</span><span>{copy.header}</span></a></header>{page === 'privacy' ? <Privacy/> : <Rules/>}</>;
}
