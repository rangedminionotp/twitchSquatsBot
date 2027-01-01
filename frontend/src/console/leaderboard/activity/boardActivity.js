import {contributionLabel} from '../../shared/reports/contributionLabel.js';

const count = value => value.toLocaleString('en-US');
const descriptions = {
  gift: n => 'Gifted '+count(n)+(n===1?' sub':' subs'),
  bits: n => 'Cheered '+count(n)+(n===1?' Bit':' Bits'),
  sub: () => 'Subscribed',
  resub: () => 'Resubscribed',
  tip: () => 'Sent a tip',
  fries: n => 'Fed the cat'+(n>1?' × '+count(n):''),
  points: n => 'Redeemed Channel Points'+(n>1?' × '+count(n):''),
};

export function activityDescription(entry) {
  const {kind,number,complete,partial,quantity} = entry;
  if (entry.system) return {icon:'sparkle',text:entry.label};
  if (kind==='set') {
    const label = number==null ? 'Completed reps' :
      (complete && !partial ? 'Completed set ' : 'Set ')+count(number);
    return {icon:'sets',text:partial ? label+' · Reps in range' : label};
  }
  const {icon,text} = contributionLabel({...entry,kind:kind==='resub'?'sub':kind});
  const format = Object.hasOwn(descriptions,kind) && descriptions[kind];
  return {icon,text:format && quantity!=null ? format(quantity) : text};
}

export function trendPath(values) {
  if (!values?.length) return '';
  const points = values.length===1 ? [values[0],values[0]] : values;
  const min = Math.min(...points);
  const span = Math.max(...points)-min;
  return points.map((value,i)=>(i?'L':'M')+(96*i/(points.length-1)).toFixed(1)+' '+
    (span ? 31-28*(value-min)/span : 18).toFixed(1)).join(' ');
}
