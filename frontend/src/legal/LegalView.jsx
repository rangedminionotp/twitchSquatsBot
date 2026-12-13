import copy from '../resourceProvider/LegalView.js';
import {viewerLinks} from '../navigation.js';

function Privacy() {
  return (
      <main className="legal-main">
    <p className="eyebrow">{copy.privacyEyebrow}</p><h1>{copy.privacyTitle}</h1>
    <p className="legal-lead">{copy.privacyDescription}</p>
    <section className="legal-card legal-note"><h2>{copy.privacySection1Title}</h2><p><strong>{copy.privacySection1Emphasis}</strong>{copy.privacySection1Description}</p></section>
    <section className="legal-card"><h2>{copy.privacySection2Title}</h2><ul><li>{copy.privacySection2Item1}</li><li>{copy.privacySection2Item2}</li><li>{copy.privacySection2Item3}</li></ul></section>
    <section className="legal-card"><h2>{copy.privacySection3Title}</h2><p>{copy.privacySection3Description}</p></section>
    <section className="legal-card"><h2>{copy.privacySection4Title}</h2><p>{copy.privacySection4Description}</p></section>
    <section className="legal-card"><h2>{copy.privacySection5Title}</h2><p>{copy.privacySection5DescriptionStart}<strong>{copy.privacySection5ActionLabel}</strong>{copy.privacySection5DescriptionEnd}</p></section>
    <section className="legal-card"><h2>{copy.privacySection6Title}</h2><p>{copy.privacySection6Description}</p></section>
    <div className="legal-actions"><a className="button primary" href={viewerLinks.viewer}>{copy.privacyPrimaryLink}</a><a className="button secondary" href={viewerLinks.rules}>{copy.privacySecondaryLink}</a></div>
    <p className="legal-updated">{copy.privacyUpdatedNotice}</p>
  </main>
  );
}

function Rules() {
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

export function LegalView({page}) {
  return <><header className="topbar"><a className="brand" href={viewerLinks.viewer}><span className="brand-mark">{copy.brandIcon}</span><span>{copy.header}</span></a></header>{page === 'privacy' ? <Privacy/> : <Rules/>}</>;
}
