import {supportIconPath} from '../../../../../static/control/js/state.js';

const iconPaths = {
  sub: supportIconPath('subs'),
  gift: supportIconPath('gift_subs'),
  bits: supportIconPath('bits'),
  donation: supportIconPath('donation'),
  points: 'M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4z',
};

export function RewardIcon({kind}) {
  if (kind === 'fries') return <img className="reward-rule-icon" src="/assets/home-fries-e7885d94a6.webp" alt=""/>;
  return <svg className="reward-rule-icon" aria-hidden="true" viewBox="0 0 24 24">
    <path d={iconPaths[kind === 'pointsQueue' ? 'points' : kind]}/>
  </svg>;
}
