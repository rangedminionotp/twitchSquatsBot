import copy from '../resourceProvider/pages/LegalView.js';
import {viewerLinks} from '../shared/navigation/navigation.js';

export function Rules() {
  return (
      <main className="legal-main">
    <p className="eyebrow">{copy.rulesEyebrow}</p><h1>{copy.rulesTitle}</h1>
    <p className="legal-lead">{copy.rulesDescription}</p>
    <section className="legal-card"><h2>{copy.rulesSection1Title}</h2><ul><li>{copy.rulesSection1Item1}</li><li>{copy.rulesSection1Item2}</li><li>{copy.rulesSection1Item3}</li><li>{copy.rulesSection1Item4}</li></ul></section>
    <section className="legal-card"><h2>{copy.rulesSection2Title}</h2><p>{copy.rulesSection2DescriptionStart}<strong>{copy.rulesSection2Emphasis}</strong>{copy.rulesSection2DescriptionEnd}</p></section>
    <section className="legal-card"><h2>{copy.rulesSection3Title}</h2><p>{copy.rulesSection3Description}</p></section>
    <section className="legal-card legal-note"><h2>{copy.rulesSection4Title}</h2><p><strong>{copy.rulesSection4Emphasis}</strong>{copy.rulesSection4Description}</p></section>
    <section className="legal-card"><h2>{copy.rulesSection5Title}</h2><p>{copy.rulesSection5Description}</p></section>
    <div className="legal-actions"><a className="button primary" href={viewerLinks.viewer}>{copy.privacyPrimaryLink}</a><a className="button secondary" href={viewerLinks.privacy}>{copy.rulesSecondaryLink}</a></div>
    <p className="legal-updated">{copy.rulesUpdatedNotice}</p>
  </main>
  );
}
