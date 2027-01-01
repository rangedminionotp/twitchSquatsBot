import {Star, Gem, Dumbbell, Utensils} from 'lucide-react';
import {previewChoices} from '../../shared/overlay/overlayDesign.js';

const icons = {sub:Star,bits:Gem,fries:Utensils,rep:Dumbbell};

export function QuickEvents({snapshot,trial,testEvent}) {
  return <div className="design-trials">
    {previewChoices(snapshot.rules).map(choice=>{
      const Icon = icons[choice.kind];
      return <button key={choice.kind} data-kind={choice.kind} type="button" className="btn btn-secondary"
        aria-pressed={trial?.kind===choice.kind}
        onClick={()=>testEvent(choice)}>
        <Icon size={16} aria-hidden="true"/>{choice.label}
      </button>;
    })}
  </div>;
}
