"""Render HTML views with their matching caption resources."""
import json
import re
from html import escape


CAPTION = re.compile(r"\{\{([a-zA-Z][a-zA-Z0-9]*)\}\}")


def view_captions(path):
    resource = path.parent / "resourceProvider" / (path.stem + ".json")
    return json.loads(resource.read_text(encoding="utf-8"))


def render_view(path, **captions):
    values = {**view_captions(path), **captions}
    source = path.read_text(encoding="utf-8")
    return CAPTION.sub(lambda match: escape(values[match[1]], quote=True), source)
