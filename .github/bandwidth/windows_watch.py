"""Windows user-session backup. No Render credential, token file or cloud writes."""
from datetime import datetime, timezone
import json
from pathlib import Path
import subprocess
import sys

GH = r'C:\Program Files\GitHub CLI\gh.exe'
REPO = 'rangedminionotp/twitchSquatsBot'
WORKFLOW = 'exerfries-bandwidth.yml'
EVENT = 'exerfries-bandwidth-fallback'


def needed(runs, now):
    for run in runs:
        if run['headBranch'] != 'main' or run['event'] not in ('schedule', 'repository_dispatch'):
            continue
        age = (now - datetime.fromisoformat(run['createdAt'].replace('Z', '+00:00'))).total_seconds()
        if run['status'] != 'completed' and age < 360:
            return False
        if run['conclusion'] == 'success' and age < 570:
            return False
    return True


def gh(*args):
    result = subprocess.run([GH, *args], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                            stdin=subprocess.DEVNULL, timeout=45, check=True,
                            creationflags=subprocess.CREATE_NO_WINDOW)
    return result.stdout


def check():
    rows = json.loads(gh('run', 'list', '-R', REPO, '--workflow', WORKFLOW, '--branch', 'main',
                         '--limit', '30', '--json', 'headBranch,event,createdAt,status,conclusion'))
    if not needed(rows, datetime.now(timezone.utc)):
        return 'recent'
    gh('api', '--method', 'POST', 'repos/' + REPO + '/dispatches', '-f', 'event_type=' + EVENT)
    return 'dispatched'


if __name__ == '__main__':
    try:
        status = check()
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError) as exc:
        status = 'error-' + type(exc).__name__
    # Only the last invocation and result are kept locally.
    Path(__file__).with_name('last-check.txt').write_text(
        datetime.now(timezone.utc).isoformat() + ' ' + status + '\n', encoding='ascii')
    sys.exit(1 if status.startswith('error-') else 0)
