import subprocess
import threading
import time


SOFT_LOCK_STATE = {
    "locked": False,
    "sequence": None,
    "started_at": None,
    "released_at": None,
}
SOFT_LOCK_STATE_LOCK = threading.Lock()


def lock_windows(popup_job, enabled):
    if not enabled:
        return {"enabled": False, "locked": False, "reason": "soft_lock_disabled"}

    powershell_script = r"""
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class WindowTools {
    [DllImport("user32.dll")]
    public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow);
}
"@

$targets = @(
    "League of Legends",
    "LeagueClient",
    "LeagueClientUx",
    "LeagueClientUxRender",
    "Riot Client",
    "RiotClientServices"
)

$matched = @()
Get-Process | Where-Object { $_.MainWindowHandle -ne 0 } | ForEach-Object {
    $process = $_
    $isTarget = $targets -contains $process.ProcessName
    if (-not $isTarget -and $process.MainWindowTitle) {
        foreach ($target in $targets) {
            if ($process.MainWindowTitle -like "*$target*") {
                $isTarget = $true
                break
            }
        }
    }

    if ($isTarget) {
        [WindowTools]::ShowWindowAsync($process.MainWindowHandle, 6) | Out-Null
        $matched += [PSCustomObject]@{
            process = $process.ProcessName
            title = $process.MainWindowTitle
        }
    }
}

$matched | ConvertTo-Json -Compress
"""

    with SOFT_LOCK_STATE_LOCK:
        SOFT_LOCK_STATE["locked"] = True
        SOFT_LOCK_STATE["sequence"] = popup_job.get("sequence")
        SOFT_LOCK_STATE["started_at"] = time.time()
        SOFT_LOCK_STATE["released_at"] = None

    try:
        result = subprocess.run(
            ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", powershell_script],
            capture_output=True,
            text=True,
            timeout=10,
        )
    except Exception as error:
        return {
            "enabled": True,
            "locked": True,
            "window_action": "failed",
            "reason": str(error),
            "sequence": popup_job.get("sequence"),
        }

    stdout = (result.stdout or "").strip()
    stderr = (result.stderr or "").strip()
    return {
        "enabled": True,
        "locked": True,
        "window_action": "minimize",
        "returncode": result.returncode,
        "matched_windows": stdout,
        "error": stderr,
        "sequence": popup_job.get("sequence"),
    }


def release_soft_lock(completion_payload):
    with SOFT_LOCK_STATE_LOCK:
        was_locked = SOFT_LOCK_STATE["locked"]
        SOFT_LOCK_STATE["locked"] = False
        SOFT_LOCK_STATE["released_at"] = time.time()
        released_sequence = SOFT_LOCK_STATE["sequence"]

    return {
        "released": was_locked,
        "sequence": released_sequence,
        "completion": completion_payload,
    }


def is_locked():
    with SOFT_LOCK_STATE_LOCK:
        return bool(SOFT_LOCK_STATE["locked"])
