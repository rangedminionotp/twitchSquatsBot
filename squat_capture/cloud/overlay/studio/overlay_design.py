"""Overlay validation and Free / Pro entitlements."""
import re
from squat_capture.cloud.overlay.studio.studio_schema import ASSETS, THEMES, validate_document


DEFAULT_THEME = dict(palette='classic', font='system', compact=False, mascot=True, leaders=True)
ADVANCED = {k for k, entry in THEMES.items() if entry['pro']}
DISPLAY = ('owed', 'today', 'progress', 'session')
SUB_CLIPS = tuple(k for k, entry in ASSETS.items() if entry['group'] == 'sub')
GIFT_TIERS = {k: entry['quantity'] for k, entry in ASSETS.items() if entry['group'] == 'tier'}
SET_CLIPS = tuple(k for k, entry in ASSETS.items() if entry['group'] == 'set')
VOLUMES = ('subVolume', 'stretcherVolume', 'setVolume')
COLORS = ('numberColor', 'textColor', 'backgroundColor')


def requires_pro(theme):
    return theme['palette'] in ADVANCED


def free_theme(theme):
    theme = theme.copy()
    if theme['palette'] in ADVANCED:
        theme['palette'] = 'classic'
    return theme


def validate_theme(theme):
    if not isinstance(theme, dict) or not DEFAULT_THEME.keys() <= theme.keys():
        raise ValueError()
    for field, clips in (('subAnimations', SUB_CLIPS), ('giftAnimations', (*SUB_CLIPS, 'stretcher')),
                         ('setAnimations', SET_CLIPS)):
        if field not in theme:
            continue
        picks = theme[field]
        if (not isinstance(picks, list) or len(picks) > len(clips)
                or any(clip not in clips for clip in picks) or len(set(picks)) != len(picks)):
            raise ValueError()
        if field == 'subAnimations' and theme.get('peachyDaydream', bool(picks)) != bool(picks):
            raise ValueError()
    if 'template' in theme:
        validate_document(theme['template'])
    allowed = {'template', *DEFAULT_THEME, *DISPLAY, *COLORS, *VOLUMES, 'layout', 'cat', 'rotate',
               'peachyDaydream', 'stretcherSound', 'alertSounds', 'subAnimations', 'giftAnimations', 'giftTiers', 'setAnimations'}
    if (theme.keys() - allowed
            or not isinstance(theme['palette'], str) or theme['palette'] not in THEMES
            or theme['font'] not in ('system','mono','rounded')
            or theme.get('layout','horizontal') not in ('horizontal','vertical','compact')
            or ('layout' in theme and (theme['layout']=='compact') != theme['compact'])
            or type(theme.get('alertSounds', True)) is not bool
            or type(theme.get('giftTiers', True)) is not bool
            or any(type(theme[k]) is not int or not 0 <= theme[k] <= 100 for k in VOLUMES if k in theme)
            or theme.get('stretcherSound', 'mochi') not in ('mochi', 'arcade', 'off')
            or theme.get('cat','classic') not in ('classic','lift','radio')
            or any(type(theme.get(k, True)) is not bool for k in ('compact','mascot','leaders','rotate','peachyDaydream',*DISPLAY))
            or not any(theme.get(k, True) for k in ('owed','today','progress'))
            or any(not isinstance(theme[k], str) or not re.fullmatch(r'#[0-9a-fA-F]{6}',theme[k])
                   for k in COLORS if k in theme)):
        raise ValueError()
