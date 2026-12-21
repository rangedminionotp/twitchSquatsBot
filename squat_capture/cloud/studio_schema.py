"""Data-only contracts shared with the Studio client. No template-supplied code."""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2] / 'static' / 'cloud'


def catalog(name):
    return json.loads((ROOT / 'studio' / (name + '.json')).read_text(encoding='utf-8'))


LIMITS = catalog('limits')
ASSETS = catalog('assets')
THEMES = catalog('themes')
LAYERS = catalog('layers')
TRIGGERS = catalog('triggers')
ACTIONS = catalog('actions')
METRICS = catalog('metrics')


def media_files(key, item):
    if item['player'] == 'sprite':
        return [key + suffix for suffix in ('.png', '-poster.png', '.mp3')]
    files = [key + '-poster.png'] if item.get('posterOnly') else [key + suffix for suffix in ('.webp', '-poster.webp')]
    for name in item.get('eventMedia', {}).values():
        files.extend([name + '-poster.png', name + '.webm'])
    return files + [key + tail + '.webm' for tail in
                    (['-' + variant for variant in item['variants']] if 'variants' in item else [''])]


MEDIA = frozenset('/assets/' + name for key, item in ASSETS.items() for name in media_files(key, item))
AVAILABLE = {key for key, item in ASSETS.items() if all((ROOT / f).is_file() for f in media_files(key, item))}


def require(condition):
    if not condition:
        raise ValueError('Invalid overlay template')


def exact(item, keys):
    require(isinstance(item, dict) and item.keys() == set(keys.split()))


def text(value, limit=80):
    return (isinstance(value, str) and len(value) <= limit and
            not re.search(r'[<>\x00-\x1f\ud800-\udfff]|https?://', value, re.I))


def identifier(value):
    require(isinstance(value, str) and re.fullmatch('[a-zA-Z0-9_-]{1,64}', value)
            and value not in ('__proto__', 'constructor', 'prototype'))
    return value


def items(value, maximum, minimum=0):
    require(isinstance(value, list) and minimum <= len(value) <= maximum)
    return value


def properties(definition, props, sources):
    fields = definition['fields']
    require(isinstance(props, dict) and props.keys() <= fields.keys())
    for key, field in fields.items():
        value = props.setdefault(key, field['default'])
        kind = field['kind']
        options = sources[field['source']] if 'source' in field else field.get('options')
        if kind == 'range':
            require(type(value) is int and field['min'] <= value <= field['max']
                    and (value - field['min']) % field['step'] == 0)
        elif kind == 'toggle':
            require(type(value) is bool)
        elif kind == 'text':
            require(text(value, field['maxLength']))
        elif kind == 'color':
            require(isinstance(value, str) and re.fullmatch('#[0-9a-fA-F]{6}', value))
        elif kind == 'select':
            require(isinstance(value, str) and value in options)
        elif kind == 'multi':
            items(value, field['maxItems'], field['minItems'])
            require(all(isinstance(v, str) and v in options for v in value) and len(value) == len(set(value)))
        else:
            raise ValueError('Unsupported control')


def validate_document(doc):
    exact(doc, 'schemaVersion id name classic inheritAlerts slots layers rules')
    require(type(doc['schemaVersion']) is int and doc['schemaVersion'] == 2)
    require(text(doc['name'], LIMITS['nameLength']) and doc['name'].strip())
    require(type(doc['classic']) is bool and type(doc['inheritAlerts']) is bool)
    ids = {identifier(doc['id'])}

    def register(obj):
        key = identifier(obj['id'])
        require(key not in ids)
        ids.add(key)
        return key

    slots = {}
    for slot in items(doc['slots'], LIMITS['slots']):
        exact(slot, 'id kind label')
        require(slot['kind'] in ('metric', 'reward') and text(slot['label'], LIMITS['nameLength']) and slot['label'].strip())
        require(identifier(slot['id']) not in METRICS)
        slots[register(slot)] = slot['kind']
    sources = {'animations': AVAILABLE, 'metrics': set(METRICS) | {k for k, v in slots.items() if v == 'metric'}}
    for layer in items(doc['layers'], LIMITS['layers']):
        exact(layer, 'id type visible props')
        register(layer)
        require(type(layer['visible']) is bool and identifier(layer['type']) in LAYERS)
        properties(LAYERS[layer['type']], layer['props'], sources)
    keys = set()
    for rule in items(doc['rules'], LIMITS['rules']):
        exact(rule, 'id enabled trigger tiers')
        register(rule)
        require(type(rule['enabled']) is bool)
        trigger = rule['trigger']
        exact(trigger, 'type slotId props')
        kind = identifier(trigger['type'])
        require(kind in TRIGGERS)
        definition = TRIGGERS[kind]
        properties(definition, trigger['props'], sources)
        slot = trigger['slotId']
        if definition.get('slot'):
            require(slots.get(identifier(slot)) == definition['slot'])
        else:
            require(slot is None)
        require((kind, slot) not in keys)
        keys.add((kind, slot))
        seen = set()
        for tier in items(rule['tiers'], LIMITS['tiers'], 1):
            exact(tier, 'id min exact action')
            register(tier)
            minimum = tier['min']
            require(type(minimum) is int and LIMITS['tierMinimum'] <= minimum <= LIMITS['tierMaximum']
                    and minimum not in seen)
            require(type(tier['exact']) is bool and (definition['unit'] or (minimum == 1 and not tier['exact'])))
            seen.add(minimum)
            action = tier['action']
            exact(action, 'id type props')
            register(action)
            require(identifier(action['type']) in ACTIONS)
            props = action['props']
            properties(ACTIONS[action['type']], props, sources)
            single = ACTIONS[action['type']].get('single')
            if single and props[single['mode']] == single['value']:
                require(len(props[single['items']]) == 1)
    require({k for k, v in slots.items() if v == 'reward'} == {slot for _, slot in keys if slot})
    return slots
