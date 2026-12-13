"""Registration of authenticated JSON commands."""
from dataclasses import dataclass
from typing import Callable


@dataclass(frozen=True)
class Action:
    handle: Callable
    accepts: Callable
    allow_viewer: bool
    on_error: Callable | None
    max_body: int


class ActionRegistry:
    def __init__(self):
        self._actions = {}

    def add(self, path, handle, *, fields=(), accepts=None, allow_viewer=False, on_error=None, max_body=4096):
        if not path.startswith('/api/') or path in self._actions:
            raise ValueError(f'Invalid or duplicate action route: {path}')
        expected = frozenset(fields)
        self._actions[path] = Action(handle, accepts or (lambda payload: payload.keys() == expected),
                                     allow_viewer, on_error, max_body)

    def get(self, path):
        return self._actions.get(path)

    def command(self, path, operation, *, fields=(), accepts=None, allow_viewer=False, on_error=None, max_body=4096):
        """Bind an operation that takes the authenticated user ID and payload fields."""
        def handle(session, payload, _token):
            return 200, operation(session['user_id'], **payload), False
        self.add(path, handle, fields=fields, accepts=accepts, allow_viewer=allow_viewer, on_error=on_error, max_body=max_body)
