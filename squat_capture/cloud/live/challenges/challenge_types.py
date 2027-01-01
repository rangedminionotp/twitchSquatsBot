"""Challenge definitions registered independently of Twitch and persistence."""
from dataclasses import dataclass
from typing import Literal


@dataclass(frozen=True)
class ChallengeGoal:
    unit: Literal['reps', 'seconds', 'confirmation']
    default: int
    minimum: int
    maximum: int

    def public(self):
        return {'unit': self.unit, 'default': self.default, 'min': self.minimum, 'max': self.maximum}

    def accepts(self, target):
        return type(target) is int and self.minimum <= target <= self.maximum


@dataclass(frozen=True)
class ChallengeTemplate:
    key: str
    title: str
    completion: Literal['counted', 'timed', 'manual']
    goal: ChallengeGoal
    workflow: Literal['squat_capture', 'interaction_queue']

    def public(self):
        return {'title': self.title, 'completion': self.completion, 'goal': self.goal.public(),
                'workflow': self.workflow}


SQUATS = ChallengeTemplate('squats', 'Squats', 'counted', ChallengeGoal('reps', 10, 1, 500), 'squat_capture')
HYDRATE = ChallengeTemplate('hydrate', 'Hydrate', 'manual', ChallengeGoal('confirmation', 1, 1, 1), 'interaction_queue')
PLANK = ChallengeTemplate('plank', 'Plank', 'timed', ChallengeGoal('seconds', 30, 1, 3600), 'interaction_queue')
CHALLENGE_TEMPLATES = {template.key: template for template in (SQUATS, HYDRATE, PLANK)}
INTERACTION_TEMPLATES = {key: template for key, template in CHALLENGE_TEMPLATES.items()
                         if template.workflow == 'interaction_queue'}
CUSTOM_GOALS = {
    'counted': SQUATS.goal,
    'timed': PLANK.goal,
    'manual': ChallengeGoal('confirmation', 1, 1, 500),
}


def custom_template(key, title, completion, target):
    goal = CUSTOM_GOALS.get(completion) if isinstance(completion, str) else None
    if not goal:
        raise ValueError('Choose a challenge completion method.')
    if not isinstance(title, str) or not 1 <= len(title.strip()) <= 60:
        raise ValueError('Enter a challenge name from 1 to 60 characters.')
    if not goal.accepts(target):
        raise ValueError(f'Enter a whole number from {goal.minimum} to {goal.maximum}.')
    return ChallengeTemplate(key, title.strip(), completion,
                             ChallengeGoal(goal.unit, target, goal.minimum, goal.maximum),
                             'interaction_queue')


def timer_deadline(template, seconds, now):
    if template.completion != 'timed':
        raise ValueError('This challenge does not use a timer.')
    if not template.goal.accepts(seconds):
        raise ValueError(f'Enter a whole number from {template.goal.minimum} to {template.goal.maximum} seconds.')
    return now + seconds
