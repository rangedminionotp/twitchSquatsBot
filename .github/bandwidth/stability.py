"""Audit automatic guard runs. Only GitHub Actions metadata is read."""
import json
import math
import statistics
import subprocess
import time
from collections import Counter
from datetime import timedelta
from pathlib import Path
from urllib.parse import urlencode

from guard import REPO, now, parse
from report import stamp

START = parse('2026-12-19T15:49:29Z')  # First continuous cloud timer
GUARD = 'exerfries-bandwidth.yml'
CLOCK = 'exerfries-clock.yml'
BASE = f'repos/{REPO}/actions'
BOT = 'github-actions[bot]'


def api(endpoint):
    for delay in (2, 5, 10):
        try:
            result = subprocess.run(['gh', 'api', f'{BASE}/{endpoint}'], check=True,
                                    capture_output=True, timeout=30)
            return json.loads(result.stdout)
        except (subprocess.SubprocessError, ValueError):
            time.sleep(delay)
    raise RuntimeError('GitHub Actions metadata unavailable')


def runs(workflow, start, end):
    # Keep each search under GitHub's filtered-results limit. Deduplicate IDs
    # across page boundaries while a pending timer can change status.
    found = {}
    while start < end:
        until = min(start + timedelta(hours=12), end)
        window = start.strftime('%Y-%m-%dT%H:%M:%SZ') + '..' + until.strftime('%Y-%m-%dT%H:%M:%SZ')
        for page in range(1, 11):
            query = urlencode(dict(branch='main', created=window, per_page=100, page=page))
            data = api(f'workflows/{workflow}/runs?{query}')
            if data['total_count'] > 1000:
                raise RuntimeError('Too many runs for a complete audit')
            for row in data['workflow_runs']:
                found[row['id']] = row
            if len(data['workflow_runs']) < 100:
                break
        start = until
    return sorted(found.values(), key=lambda r: r['created_at'])


def source(row):
    event = row['event']
    if event == 'schedule':
        return 'schedule'
    if event == 'repository_dispatch' and row['actor']['login'] == REPO.split('/')[0]:
        return 'fallback'
    if (event == 'workflow_dispatch' and row['display_title'] == 'Bandwidth check · clock'
            and row['actor']['login'] == BOT):
        return 'clock'
    return None


def checked(row):
    # A later manual rerun must not mask the original automatic attempt.
    jobs = api(f"runs/{row['id']}/attempts/1/jobs")['jobs']
    return next((parse(step['completed_at']) for job in jobs if job['name'] == 'check'
                 for step in job.get('steps', []) if step['name'] == 'Check Exerfries'
                 and step['conclusion'] == 'success' and step.get('completed_at')), None)


def duration(seconds):
    minutes, sec = divmod(round(seconds), 60)
    return f'{minutes}分{sec:02d}秒'


def summarize(timers, guards, start, end):
    ticks = [t for t in timers if t['display_title'] == 'Guard clock · protect']
    checks = [r for r in guards if source(r)]
    completed = sorted((r['checked'], r['id']) for r in checks
                       if r.get('checked') and start <= r['checked'] <= end)
    sources = Counter(source(r) for r in checks)
    notes = []
    missing = extra = 0
    # Associate clock dispatches by the end of their parent tick, not by
    # fixed slots. Queueing naturally shifts a chained timer each cycle.
    parents = [t for t in ticks if t['status'] == 'completed']
    matches = Counter()
    for r in checks:
        if source(r) != 'clock':
            continue
        distance, parent = min(((abs((parse(t['updated_at']) - parse(r['created_at'])).total_seconds()),
                                 t['id']) for t in parents), default=(math.inf, None))
        if distance <= 90:
            matches[parent] += 1
        elif parse(r['created_at']) < end - timedelta(minutes=2):
            notes.append(f"未匹配到计时器的触发 #{r['id']}")
    for t in ticks:
        created = parse(t['created_at'])
        if t['status'] != 'completed':
            if end - created > timedelta(minutes=15):
                notes.append(f"计时器 #{t['id']} 等待超过 15 分钟")
            continue
        if t['conclusion'] != 'success':
            notes.append(f"计时器 #{t['id']} 未成功")
        if not matches[t['id']] and parse(t['updated_at']) < end - timedelta(minutes=2):
            missing += 1
            notes.append(f"计时器 #{t['id']} 未匹配到检查，请核对")
        if matches[t['id']] > 1:
            extra += matches[t['id']] - 1
            notes.append(f"计时器 #{t['id']} 附近有多次触发")
    for r in checks:
        if r['status'] == 'completed' and (not r.get('checked') or r['conclusion'] != 'success'):
            notes.append(f"检查 #{r['id']} 未成功或步骤记录缺失（{r['conclusion']}）")
        if r['status'] != 'completed' and end - parse(r['created_at']) > timedelta(minutes=5):
            notes.append(f"检查 #{r['id']} 已等待超过 5 分钟")
        if r['run_attempt'] > 1:
            notes.append(f"检查 #{r['id']} 有重跑，统计仅取首次")
        if r.get('checked') and (r['checked'] - parse(r['created_at'])).total_seconds() > 300:
            notes.append(f"检查 #{r['id']} 触发后超过 5 分钟才完成")
    gaps = []
    short = long = 0
    previous = start
    for index, (at, rid) in enumerate(completed):
        seconds = (at - previous).total_seconds()
        if index:
            gaps.append(seconds)
            if seconds < 300:
                short += 1
                notes.append(f"疑似重复 #{completed[index-1][1]} / #{rid}，仅隔 {duration(seconds)}")
        if seconds > 900:
            long += 1
            notes.append(f"至 {stamp(at)} #{rid} 间隔 {duration(seconds)}，请核对是否漏跑")
        previous = at
    tail = (end - previous).total_seconds()
    if tail > 900:
        long += 1
        notes.append('截至报告生成，尚未见下一次成功检查，空档 ' + duration(tail))
    if not completed:
        notes.append('窗口内尚无成功检查，无法评估稳定性。')
    lines = ['## GitHub Actions · 流量保护稳定性', '',
             f'{stamp(start)} 至 {stamp(end)}，从云端保护启用起统计，最长 48 小时。',
             f"自动触发 {len(checks)} 次（云端计时 {sources['clock']}，原生定时 {sources['schedule']}，"
             f"备用 {sources['fallback']}），成功检查步骤 {len(completed)} 次，"
             f"待完成 {sum(r['status'] != 'completed' for r in checks)} 次。",
             f'未匹配检查的计时器 {missing}，疑似额外触发 {extra}，'
             f'短间隔 {short}，长空档 {long}。']
    if gaps:
        lines.append(f'平均间隔 {duration(statistics.mean(gaps))}，'
                     f'P95 {duration(sorted(gaps)[math.ceil(.95 * len(gaps))-1])}，'
                     f'最长 {duration(max(gaps))}。')
    lines += ['以实际检查步骤结束时间为准。间隔小于 5 分钟或超过 15 分钟标记复核，'
              '计时与触发按前后 90 秒匹配。异常间隔不直接判作漏跑或重复。', '']
    lines.extend('- ' + n for n in notes or ['未发现异常。'])
    return '\n'.join(lines)


def collect(end):
    start = max(START, end - timedelta(hours=48))
    guards = runs(GUARD, start, end)
    for row in guards:
        if source(row) and row['status'] == 'completed':
            row['checked'] = checked(row)
    return summarize(runs(CLOCK, start, end), guards, start, end)


if __name__ == '__main__':
    Path('stability.md').write_text(collect(now()), encoding='utf-8')
