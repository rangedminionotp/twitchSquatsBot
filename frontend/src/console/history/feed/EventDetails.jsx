import {activityReason} from './activityReason.js';
import {stamp} from './formatTime.js';

function origin(source) {
  if (source==='new_year_penalty') return 'Exerfries / System';
  if (source.startsWith('manual-')) return 'Manual';
  if (source.startsWith('channel.')) return 'Twitch';
  return {streamlabs:'Streamlabs', streamelements:'StreamElements'}[source] || 'Other';
}

export function EventDetails({item,timezone}) {
  const {before,after,occurred,base,rule,currency,tier} = item.details || {};
  const {bonus} = activityReason(item);
  const manual = item.source==='manual-adjustment' || item.details?.system;
  const units = rule && !currency && Math.floor(Number(item.quantity)/rule.unit);
  const formula = units>0 && base>0 && units*rule.reps===base;
  const explanation = item.amount===0 ? item.reason.split(' · Every ')[0] : item.reason;
  return <dl className="receipt-details">
    <div><dt>Source</dt><dd>{item.details?.report_only ? 'Subscription review · Manual' : origin(item.source)}{tier && ' · Tier '+Number(tier)/1000}
      {item.recovered && ' · Name restored'}</dd></div>
    {occurred!=null && <div><dt>{item.source.includes('redemption') ? 'Redeemed' : 'Twitch notification'}</dt>
      <dd>{stamp(occurred,timezone)}</dd></div>}
    {!manual && base!=null && item.amount!==0 && <>
      <div><dt>{base<0 ? 'Forgiven' : 'Base reward'}</dt>
        <dd>{formula && units+' × '+rule.reps+' = '}{Math.abs(base)}</dd></div>
      {item.amount>0 && <div><dt>Bonus</dt><dd>{bonus>0 ? '+'+bonus : '0'}</dd></div>}
    </>}
    <div><dt>Squats owed</dt><dd>{item.details?.report_only ? 'Unchanged' : before==null ? 'Not recorded' : before+' → '+after}</dd></div>
    {manual ? <div className="receipt-rule"><dt>Balance only</dt><dd>Excluded from rewards and rankings.</dd></div> :
      <div className="receipt-rule"><dt>{item.amount===0 ? 'Reason' : 'Rule at the time'}</dt>
        <dd>{explanation}</dd></div>}
  </dl>;
}
