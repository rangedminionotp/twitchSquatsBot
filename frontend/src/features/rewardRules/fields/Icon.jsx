import {CircleDollarSign, Diamond, Gift, Info, Link2, Pencil, Radio, RotateCcw, Star, Ticket} from 'lucide-react';

const icons = {
  sub:Star, gift:Gift, bits:Diamond, bits_bundle:Diamond, reward:Ticket, tip:CircleDollarSign,
  edit:Pencil, reset:RotateCcw, links:Link2, info:Info, radio:Radio,
};

export function Icon({name}) {
  if (name === 'fries') return <span className="rule-symbol" data-kind="fries" aria-hidden="true">🍟</span>;
  const Symbol = icons[name];
  return <Symbol className="reward-rule-icon" data-kind={name} aria-hidden="true"/>;
}
