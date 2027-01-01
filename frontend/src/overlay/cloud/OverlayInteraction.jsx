import copy from '../../resourceProvider/overlay/OverlayView.js';
import interactionCopy from '../../resourceProvider/console/InteractionChallenges.js';
import {ChallengeCountdown} from '../../shared/challenges/ChallengeCountdown.jsx';

export function OverlayInteraction({interaction}) {
  return <p className="cloud-interaction" role="status">
      {interaction.completed ? interactionCopy.overlayCompleted(interaction.title)
        : <>{interactionCopy.overlayPending(interaction.title, interaction.viewer)}
          {interaction.ends_at != null && <><span>{copy.symbol3}</span>
            <ChallengeCountdown endsAt={interaction.ends_at} title={interaction.title}/></>}
          {(interaction.completion === 'counted' || interaction.completion === 'manual' && interaction.goal?.default > 1) &&
            <span>{copy.symbol3}{interactionCopy.progress(interaction.progress, interaction.goal.default)}</span>}</>}
    </p>;
}
