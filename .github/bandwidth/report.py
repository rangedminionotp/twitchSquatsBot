"""Read-only 48-hour Exerfries outbound traffic report."""
import math
import os
import time
from datetime import timedelta
from pathlib import Path
from urllib.parse import urlencode
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from guard import RENDER, Guard, now, parse, request

HOUR = timedelta(hours=1)
LIMIT = 5120
CUTOFF = 4864


def hourly(rows, through):
    totals = [r for r in rows if {'field': 'trafficSource', 'value': 'total'} in r['labels']]
    if len(totals) != 1 or totals[0]['unit'] != 'mb':
        raise ValueError('Expected one Render total in MB')
    samples = {}
    for point in totals[0]['values']:
        at, amount = parse(point['timestamp']), float(point['value'])
        if at > through:
            continue
        if (at.minute or at.second or at.microsecond or not math.isfinite(amount)
                or amount < 0 or samples.get(at, amount) != amount):
            raise ValueError('Unexpected hourly data')
        samples[at] = amount
    if not samples:
        raise ValueError('Missing Render readings')
    return samples


def stamp(at):
    try:
        return at.astimezone(ZoneInfo('America/Los_Angeles')).strftime('%Y-%m-%d %H:%M PT')
    except ZoneInfoNotFoundError:
        return at.strftime('%Y-%m-%d %H:%M UTC')


def forecast(rate, days):
    mb = rate * days * 24
    result = '预计够用' if mb < CUTOFF else '可能触发保护' if mb <= LIMIT else '预计超过额度'
    return f'| {days} 天 | {mb / 1024:.2f} GB | {result} |'


def report(rows, clock, paused):
    # Each timestamp closes the preceding hour. Allow for Render's reporting delay.
    end = clock.replace(minute=0, second=0, microsecond=0) - HOUR
    samples = hourly(rows, end)
    start = end - 48 * HOUR
    window = [v for t, v in samples.items() if start < t <= end]
    if not window:
        raise ValueError('No recent hourly readings')
    total = math.fsum(window)
    rate = total / len(window)
    lines = ['## Exerfries · 48 小时出站流量', '',
             f'{stamp(start)} 至 {stamp(end)}，共取得 {len(window)}/48 个小时读数。',
             f'已记录 **{total:.2f} MB**，平均 **{rate:.2f} MB/小时**。', '']
    if len(window) < 48:
        lines.append('⚠️ 数据不完整。缺失时段未按零计算，以下推算仅供参考。')
    if paused:
        lines.append('⚠️ 服务当前已暂停，不能据此推断正常运行时的用量。')
    lines += ['', '| 按当前均速 | 月用量 | 判断 |', '| --- | ---: | --- |',
              forecast(rate, 30), forecast(rate, 31), '']
    first = clock.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    next_month = (first + timedelta(days=32)).replace(day=1)
    month = [v for t, v in samples.items() if first < t <= end]
    used = math.fsum(month)
    if end > first:
        complete = len(month) == (end - first) // HOUR
        if not complete:
            lines.append('月度数据不完整，以下为乐观估算，请核对工作区账单。')
        projected = used + rate * ((next_month - end) / HOUR)
        qualifier = '约' if complete else '至少'
        lines.append(f'本月截至统计时点{qualifier} **{used / 1024:.3f} GB**，'
                     f'按此均速月底{qualifier} **{projected / 1024:.3f} GB**。')
        for label, limit in [('95% 保护线（4.75 GB）', CUTOFF), ('5 GB 额度', LIMIT)]:
            left = limit - used
            message = '还剩' if complete else '余量上限'
            message = '已达到' if left <= 0 else f'{message} {left:.1f} MB'
            if left > 0 and projected >= limit:
                message += '，按此均速预计 ' + stamp(end + HOUR * (left / rate)) + ' 达到'
            lines.append(f'- {label}：{message}')
    else:
        lines.append('本月还没有完整小时数据。')
    lines += ['', '数据来自 Render 单服务小时指标，按 1024 MB/GB 换算。工作区共享额度，'
              '账单可能有延迟。预测假设用量不变且不中断，应用保护可能提前触发。']
    return '\n'.join(lines)


def fetch(clock):
    target = Guard(os.environ['SERVICE_ID'], os.environ['GUARD_KEY'], 'unused')
    paused = target.service()['suspended'] != 'not_suspended'
    month_start = clock.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    begin = min(month_start, clock - 51 * HOUR)
    query = urlencode({'resource': target.sid, 'startTime': begin.strftime('%Y-%m-%dT%H:%M:%SZ')})
    rows = request(RENDER + '/metrics/bandwidth-sources?' + query, target.token)
    return report(rows, clock, paused)


if __name__ == '__main__':
    clock = now()
    for attempt in range(3):
        try:
            result = fetch(clock)
            break
        except (OSError, ValueError, KeyError, RuntimeError, TypeError):
            if attempt == 2:
                raise SystemExit('Could not verify Render metrics. No report generated.') from None
            time.sleep(15)
    Path('report.md').write_text(result + '\n', encoding='utf-8')
