export const supportSources = [['subs','Twitch subscriptions'], ['bits','Twitch Bits'], ['streamlabs','Streamlabs'], ['streamelements','StreamElements']];

export function supportValues(form) {
  const values = Object.fromEntries(new FormData(form));
  for (const [key] of supportSources) values[`${key}_enabled`] = values[`${key}_enabled`] ? '1' : '0';
  if (values.bits_enabled === '1') values.bits_bundle_enabled = values.bits_bundle_enabled ? '1' : '0';
  for (const key of ['streamlabs_token','streamelements_token']) if (!values[key]?.trim()) delete values[key];
  return values;
}

export function leagueValues(form) {
  const values = Object.fromEntries(new FormData(form));
  values.riot_check_enabled = values.riot_check_enabled ? '1' : '0';
  if (!values.riot_api_key?.trim()) delete values.riot_api_key;
  return values;
}
