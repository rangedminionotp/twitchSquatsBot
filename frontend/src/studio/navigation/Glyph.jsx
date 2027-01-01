import {CircleDollarSign, Hash, Cat, Gauge, ChartColumn, Trophy, Type, Calendar, Video, Star, Gift, Gem, Ticket, Dumbbell, Radio} from 'lucide-react';

const icons={CircleDollarSign,Hash,Cat,Gauge,ChartColumn,Trophy,Type,Calendar,Video,Star,Gift,Gem,Ticket,Dumbbell};

export function Glyph({definition}) {
  const Icon=icons[definition?.icon]??Radio;
  return <Icon size={16} aria-hidden="true"/>;
}
