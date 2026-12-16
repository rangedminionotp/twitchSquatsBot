"""Explicitly paired counter. Only one-use rep tickets leave this process."""
import asyncio
import ctypes
from ctypes import wintypes
import json
import time
from queue import Queue, Empty
from threading import Thread
from urllib.error import HTTPError
from urllib.request import build_opener, HTTPRedirectHandler, Request

ORIGIN = 'https://exerfries.onrender.com'


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def send(path, key, data):
    request = Request(ORIGIN + '/desktop/' + path, json.dumps(data).encode(),
                      {'Content-Type':'application/json', 'Authorization':'Bearer '+key})
    with build_opener(NoRedirect).open(request, timeout=3) as response:
        return json.load(response)


class Blob(ctypes.Structure):
    _fields_ = [('size', wintypes.DWORD), ('data', ctypes.c_void_p)]


def protect(data, decrypt=False):
    crypt = ctypes.windll.crypt32
    fn = crypt.CryptUnprotectData if decrypt else crypt.CryptProtectData
    buf = ctypes.create_string_buffer(data)
    source, out = Blob(len(data), ctypes.addressof(buf)), Blob()
    if not fn(ctypes.byref(source), None, None, None, None, 1, ctypes.byref(out)):
        raise ctypes.WinError()
    try:
        return ctypes.string_at(out.data, out.size)
    finally:
        ctypes.windll.kernel32.LocalFree(ctypes.c_void_p(out.data))


def pair(path, code):
    result = send('pair', code.strip().upper(), {})
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(protect(json.dumps(result).encode()))
    return result['login']


def credentials(path):
    return json.loads(protect(path.read_bytes(), decrypt=True))


class Sync:
    """One writer per camera session. Never buffer reps through a disconnect."""
    def __init__(self, token, report):
        self.token, self.report = token, report
        self.events = Queue()
        self.valid_until = 0
        self.thread = Thread(target=self.run, daemon=True)
        self.thread.start()

    async def permission(self):
        """Preflight without claiming a set. Heartbeats renew permission once open."""
        try:
            result = await asyncio.to_thread(send, 'status', self.token, {})
            self.report(result['status'])
            if result.get('allowed') is True:
                self.valid_until = time.monotonic() + 10
                return True
        except HTTPError as error:
            self.report('Pair again' if error.code == 401 else 'Sync unavailable')
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            self.report('Sync offline')
        self.valid_until = 0
        return False

    def allowed(self):
        return time.monotonic() < self.valid_until

    def event(self, value):
        self.events.put((value,time.monotonic()))

    def run(self):
        active = False
        ticket = None
        ready = 0
        while True:
            try:
                event, when = self.events.get(timeout=4)
            except Empty:
                event, when = 'heartbeat', time.monotonic()
            if event in ('off','stop'):
                if active:
                    try:
                        send('off',self.token,{})
                    except (OSError,ValueError):
                        pass  # The lease also expires without a heartbeat.
                if event == 'stop':
                    return
                active = False
                ticket = None
                self.report('Camera off')
                continue
            if event == 'on':
                active = True
                ticket = None
            if not active:
                continue
            if event == 'rep' and (not ticket or when < ready or time.monotonic()-when > 3):
                self.report('Rep skipped · Not connected')
                continue
            payload = {'ticket':ticket if event == 'rep' else None}
            try:
                try:
                    result = send('sync', self.token, payload)
                except HTTPError:
                    raise
                except OSError:
                    if not payload['ticket']:
                        raise
                    result = send('sync', self.token, payload)
                if not ticket or not result.get('ticket'):
                    ready = time.monotonic()
                ticket = result.get('ticket')
                self.report(result['status'])
            except HTTPError as error:
                ticket = None
                self.report({401:'Pair again',409:'Another camera or paused set'}.get(error.code,'Sync unavailable'))
            except (OSError, ValueError, KeyError, TypeError, AttributeError):
                ticket = None
                self.report('Sync offline · Camera stopping')
            self.valid_until = time.monotonic() + 10 if ticket else 0
