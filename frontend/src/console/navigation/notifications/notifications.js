import {listenerStatus} from '../../setup/setupProgress.js';

export function reviewKey(item) {
  return item.reason ? [item.reason,item.viewer_ref,item.at].join('-')
    : ['renewal',item.viewer_ref,item.months].join('-');
}

const reasons = {
  duplicate: 'Possible duplicate subscription',
  missing: 'Missing subscription record',
  unconfirmed: 'Membership not confirmed',
  tenure: 'Check subscription months',
};

export function notifications(check, listener, authorization) {
  const items = [];
  const add = (title, detail, target='subscriptions') => items.push({title,detail,target});
  if (authorization==='reconnect_required' || (listener?.enabled && listener.message==='reconnect_required')) {
    add('Reconnect Twitch','Review your Twitch permissions','twitch-permissions');
  } else if (listener?.enabled && listener.message!=='no_rules' &&
    (listenerStatus(listener)==='Needs attention' || listener.subscriptions?.some(s=>s.status==='revoked'))) {
    add('Twitch events need attention','Check your live event connection','event-listener');
  }
  if (check?.failed || check?.stale) {
    add(check.failed?'Subscription check failed':'Subscription check overdue','Review the last successful check');
  }
  if (['reconnect','retrying','check authorization'].includes(check?.badge_status)) {
    add('Chat badge checks interrupted','Check your chat connection');
  }
  const reviews = [...(check?.renewals || []), ...(check?.findings || [])];
  reviews.sort((a,b)=>(b.observed ?? b.at)-(a.observed ?? a.at));
  for (const item of reviews.slice(0,8)) {
    const detail = item.months && (item.prior || item.previous)
      ? item.viewer+' · '+(item.prior || item.previous)+' to '+item.months+' months'
      : item.viewer;
    add(reasons[item.reason] || 'Possible missed renewal',detail,reviewKey(item));
  }
  const more = (check?.count || 0)+(check?.renewal_count || 0)-Math.min(8,reviews.length);
  return {items,more,count:items.length+more};
}
