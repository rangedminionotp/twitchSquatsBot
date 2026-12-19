"""Send only a successful automatic guard heartbeat. Never print the URL."""
import os
import re
import time
from urllib.error import URLError
from urllib.request import Request, build_opener

from guard import NoRedirect


def notify(url):
    if not url:
        print('Independent monitor is not configured.')
        return
    if not re.fullmatch(r'https://hc-ping\.com/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/?', url):
        raise SystemExit('Invalid heartbeat configuration.')
    req = Request(url.rstrip('/'), method='GET')
    opener = build_opener(NoRedirect)
    for delay in (0, 2, 6):
        if delay:
            time.sleep(delay)
        try:
            with opener.open(req, timeout=5) as response:
                if response.status == 200 and response.read(64).strip() == b'OK':
                    print('Independent monitor acknowledged this check.')
                    return
        except (URLError, OSError):
            pass
    raise SystemExit('Independent monitor did not acknowledge the check.')


if __name__ == '__main__':
    notify(os.environ.get('PING_URL'))
