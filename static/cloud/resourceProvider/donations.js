function amountLabel(unit, currency) {
  const amount = Number(unit).toLocaleString('en-US', {maximumSignificantDigits: 20});
  return currency === 'USD' ? '$' + amount : amount + ' ' + currency;
}

export const donations = {
  streamlabsTitle: 'Streamlabs tips',
  elementsTitle: 'StreamElements tips',
  description: 'Use the Streamlabs account linked to this Twitch channel. Tips stay paused after connecting.',
  connect: 'Connect with Streamlabs ↗',
  reconnect: 'Reconnect with Streamlabs ↗',
  unavailable: 'Streamlabs sign-in is unavailable on this server.',
  disconnect: 'Disconnect',
  confirmDisconnect: 'Disconnect this tip feed? Your rule and squat totals will stay saved.',
  edit: 'Edit rule',
  cancel: 'Cancel',
  save: 'Save changes',
  enable: 'Enable tips',
  pause: 'Pause tips',
  confirmEnable: 'Enable counting for future Streamlabs tips? Matching tips will increase your real squats owed.',
  setup: 'Connect StreamElements',
  tokenLabel: 'StreamElements JWT token',
  channelLabel: 'Channel ID',
  elementsHelp: 'Manual setup requires a StreamElements token and channel ID. The token is encrypted on the server.',
  duplicateNote: 'Use only one provider for the same tip feed to avoid counting tips twice.',
  amountLabel: 'Tip amount',
  every: 'For every',
  add: 'Squats to add',
  limitTitle: 'Squat limits',
  perTip: 'Max per tip',
  perDay: 'Max per day',
  limitHelp: 'Limits include bonuses. Enter 0 for no limit.',
  limitSummary: (perTip, daily) => [perTip && perTip + ' per tip', daily && daily + ' per day'].filter(Boolean).join(' · ') || 'No limits',
  discard: 'Discard',
  previewRate: (dirty, dailyLimit) => 'Using ' + (dirty ? 'unsaved changes' : 'saved rules') +
    (dailyLimit ? ' and a fresh daily allowance.' : '.'),
  draftHelp: 'Save or discard your changes before managing the connection.',
  rateHelp: 'Only full amounts count within each tip. Changes apply to future tips once saved.',
  squatUnit: count => count === 1 ? 'squat' : 'squats',
  invalidRule: 'Check the amount, currency, squat count and limits above.',
  invalidAmount: 'Enter a positive amount up to 1,000,000.',
  unitLength: 'Use up to 20 characters for the amount.',
  breakdown: ({base, bonus, capped}) => base + ' base + ' + bonus + ' bonus' + (capped ? ' · Limit applied' : ''),
  currencyLabel: 'Currency',
  countLabel: 'Squats',
  ruleHelp: 'Each tip counts in whole units of the selected currency. Leftover amounts don’t carry over.',
  summary: ({unit, currency, squats, rate_enabled}, linked) => {
    if (rate_enabled === false) return 'Base rate paused in Reward rules. Enabled bonuses still apply to connected tips.';
    const amount = amountLabel(unit, currency);
    const reps = squats === 1 ? '1 squat' : squats + ' squats';
    return linked ? amount + ' = ' + reps : 'Every ' + amount + ' adds ' + reps;
  },
  pointsOnly: 'Tips won’t add squats in Channel Points only mode.',
  rulesLink: 'Change reward mode',
  unlinked: 'Not connected',
  connected: 'Listening',
  connecting: 'Connecting…',
  retrying: 'Connection lost. Retrying…',
  inactive: 'Connected / Paused',
  saved: 'Rule saved.',
  removed: 'Disconnected. Your rule is saved.',
  failed: 'Couldn’t save changes. Check your settings and try again.',
  connectFailed: 'Couldn’t start authorization. Try again.',
  callback: {
    linked: 'Streamlabs connected. Tips are paused until you enable them.',
    mismatch: 'We couldn’t verify the same Twitch channel. Check the account linked to Streamlabs and try again.',
    invalid: 'This connection request expired or your settings changed. Please try again.',
    cancelled: 'Authorization cancelled. Your settings are unchanged.',
    failed: 'Couldn’t connect to Streamlabs. Check app access and try again.',
  },
};

// The base-rate toggle only affects pricing. The feed has its own connection state.
export function tipConnection(config, worker) {
  if (!config?.token_configured) return 'unlinked';
  if (!config.enabled) return 'inactive';
  if (worker === 'Listening') return 'connected';
  if (worker?.startsWith('Disconnected')) return 'retrying';
  return 'connecting';
}
