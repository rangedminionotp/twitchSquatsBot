import shlex
import subprocess

from squat_capture.shared.paths import PROJECT_ROOT


def check_game(config, default_enabled, command_line):
    configured_enabled = config.get("riot_check_enabled")
    riot_check_enabled = configured_enabled == "1" if configured_enabled != "" else default_enabled
    if not riot_check_enabled:
        return True, "riot_check_disabled"

    try:
        command = shlex.split(command_line)
        result = subprocess.run(
            command,
            capture_output=True,
            text=True,
            timeout=20,
            cwd=PROJECT_ROOT,
        )
    except Exception as error:
        return False, f"riot_check_failed:{error}"

    stdout = (result.stdout or "").strip().lower()
    stderr = (result.stderr or "").strip()

    if result.returncode != 0:
        return False, f"riot_check_nonzero:{result.returncode}:{stderr or stdout}"

    if stdout == "false":
        return True, "riot_idle"

    if stdout == "true":
        return False, "riot_in_game_or_unknown"

    return False, f"riot_check_unexpected_output:{stdout}"
