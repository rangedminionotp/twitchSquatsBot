import copy from '../../../resourceProvider/console/SettingsView.js';
import {useState} from 'react';
import {Field} from './Field.jsx';

export function SupportRule({source, title, data, status}) {
  const [enabled, setEnabled] = useState(data[`${source}_enabled`] === '1');
  const [bundle, setBundle] = useState(data.bits_bundle_enabled === '1');
  const donation = source === 'streamlabs' || source === 'streamelements';
  return <section><h3>{title}</h3><p className="hint">{status}</p>
    <label><input type="checkbox" name={`${source}_enabled`} checked={enabled} onChange={event => setEnabled(event.target.checked)}/>{copy.enabled}</label>
    <fieldset disabled={!enabled}>
      {source !== 'subs' && <Field data={data} name={`${source}_unit`} label={donation ? copy.donationAmount : copy.bitsPerUnit} type="number" min={donation ? '.01' : '1'} step={donation ? '.01' : '1'} required/>}
      <Field data={data} name={`${source}_squats`} label={copy.squatsOwedPerUnit} type="number" min="1" required/>
      {donation && <><Field data={data} name={`${source}_currency`} label={copy.currency} maxLength={3}/><Field data={data} name={`${source}_token`} label={copy.connectionToken} type="password" autoComplete="new-password" placeholder={data[`${source}_token`] ? copy.savedTokenPlaceholder : copy.tokenPlaceholder}/></>}
      {source === 'streamelements' && <Field data={data} name="streamelements_channel" label={copy.channelId}/>}
      {source === 'bits' && <><label><input type="checkbox" name="bits_bundle_enabled" checked={bundle} onChange={event => setBundle(event.target.checked)}/>{copy.largeCheerBundle}</label>
        <fieldset disabled={!bundle}><Field data={data} name="bits_bundle_unit" label={copy.bitsPerBundle} type="number" min="1" required/><Field data={data} name="bits_bundle_squats" label={copy.squatsPerBundle} type="number" min="1" required/></fieldset></>}
    </fieldset>
  </section>;
}
