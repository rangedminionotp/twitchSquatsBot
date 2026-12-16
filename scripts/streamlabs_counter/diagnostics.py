"""Local-only counter health snapshot. Never serialize raw UI or server messages."""
from collections import Counter
from datetime import datetime, timezone
import json
import sys
import time


CHECKS = {
    'Camera': 'camera', 'Pose model': 'model', 'Streamlabs': 'streamlabs',
    'Twitch': 'twitch', 'Daily limit': 'daily_limit', 'Live sync': 'live_sync',
    'Pairing': 'pairing', 'Counter': 'counter', 'Connection': 'connection',
    'Camera changed': 'camera_changed', 'Check failed': 'check_failed',
}
ISSUES = {
    'Allow desktop camera access in Windows Settings': 'camera_permission',
    'Camera unavailable or busy · Retrying': 'camera_retry',
    'Waiting for Streamlabs Desktop': 'streamlabs_wait',
    'Sync offline · Camera stopping': 'sync_lost',
    'Sync offline': 'sync_offline',
    'Pair again': 'pairing_expired',
    'Another camera or paused set': 'camera_conflict',
    'Duplicate rep ignored': 'duplicate_ignored',
    'Rep skipped · Not connected': 'rep_skipped',
    'Set changed · Rep skipped': 'set_changed',
    'Sync unavailable': 'sync_unavailable',
}


class Diagnostics:
    def __init__(self):
        self.started = time.monotonic()
        self.checks = {}
        self.checked_at = None
        self.issues = Counter()
        self.last_issue = None
        self.dry_run = 'not_run'

    def checked(self, rows):
        self.checked_at = datetime.now(timezone.utc).isoformat()
        self.checks = {CHECKS[name]: bool(ok) for name, _, ok in rows if name in CHECKS}

    def observe(self, kind, data):
        issue = None
        if kind == 'progress':
            issue = ISSUES.get(data[0])
        elif kind == 'sync':
            text = data.partition(' · ')[2] if data.startswith('@') else data
            issue = ISSUES.get(text)
        elif kind == 'error':
            issue = 'worker_failed'
        if issue:
            self.issues[issue] += 1
            self.last_issue = issue
        if self.dry_run == 'running':
            self.dry_run = {'passed': 'passed', 'error': 'failed', 'idle': 'stopped'}.get(kind, 'running')

    def export(self, directory, *, paired, selected, test_mode, running):
        now = datetime.now(timezone.utc)
        report = dict(schema=1, exported_utc=now.isoformat(),
                      uptime_seconds=int(time.monotonic() - self.started),
                      python=list(sys.version_info[:3]), packaged=bool(getattr(sys, 'frozen', False)),
                      pairing_saved=bool(paired), camera_selected=bool(selected),
                      test_mode=bool(test_mode), session_running=bool(running),
                      last_preflight_utc=self.checked_at, last_preflight=self.checks,
                      dry_run=self.dry_run, last_issue=self.last_issue, signals=dict(self.issues))
        directory.mkdir(parents=True, exist_ok=True)
        path = directory / now.strftime('Exerfries-%Y%m%d-%H%M%S-%f.json')
        with path.open('x', encoding='utf-8') as output:
            json.dump(report, output, indent=2)
        return path
