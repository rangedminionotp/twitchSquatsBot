// Navigation hints can open a review, never issue commands.
export function viewerEntry(search) {
  const p = new URLSearchParams(search);
  const channel = p.get('channel');
  const login = p.get('login');
  return {
    channel, login, move:p.get('move'),
    review:login==='ok' && channel && ['join','redeem','earn'].includes(p.get('review')) ? {
      kind:p.get('review'), id:p.get('reward'), round:Number(p.get('round')), price:Number(p.get('price'))
    } : null,
  };
}

export function loginLink(channel, tab, move, review, round, term) {
  const query = new URLSearchParams({flow:'welcome',tab});
  if (channel) query.set('channel',channel);
  if (term) query.set('find',term);
  if (move) query.set('move',move);
  if (review) {
    query.set('review',review.kind);
    if (round) query.set('round',round);
    if (review.item) {
      query.set('reward',review.item.id);
      query.set('price',review.item.price);
    }
  }
  return '/viewer/login?'+query;
}

export function reviewStatus(review, game) {
  if (review.round !== game.round) return 'That round ended. Choose again in the current round.';
  if (game.paused) return 'Play is paused.';
  if (review.kind==='join') return game.joined ? 'You’re already in this round.' : '';
  const item = game.rewards.find(r => r.id===review.id);
  if (!item) return 'This reward is no longer available.';
  if (item.price!==review.price) return 'The price changed. Select the reward again.';
  return item.reason || (game.coins < item.price ? 'You need more Paw Coins.' : '');
}

export function playSquats(count, signed=false) {
  const amount = Math.abs(count);
  return (count<0?'−':signed && count>0?'+':'') + amount + (amount===1?' Play squat':' Play squats');
}

export const pawCoins = n => n.toLocaleString() + (n===1?' Paw Coin':' Paw Coins');

// The existing API distinguishes a shortfall from policy blocks via its reason.
export function shortfall(item, game) {
  if (!item || game.paused || (item.reason && !/^Need [0-9]+ more$/.test(item.reason))) return 0;
  return Math.max(0,item.price-game.coins);
}

export function earningBlock(game, viewer, cameraSupported) {
  if (!viewer.playCsrf || game.role!=='viewer') return 'Earning is unavailable for this account.';
  if (game.paused) return 'The streamer paused Play.';
  if (game.earned>=game.daily) return 'Daily Paw Coin limit reached. Come back tomorrow.';
  if (viewer.cap) return 'Daily exercise limit reached. Come back tomorrow.';
  if (viewer.pending) return 'Retry your saved reps before starting another set.';
  if (!cameraSupported) return 'Camera access needs a supported browser on HTTPS or localhost.';
  if (viewer.cameraUnavailable) return viewer.cameraUnavailable;
  return '';
}

export function matchesEarningSession(session, csrf, channel) {
  return !!session.play && session.role==='viewer' && !!csrf && session.csrf===csrf &&
    !!channel && session.community?.channel===channel;
}
