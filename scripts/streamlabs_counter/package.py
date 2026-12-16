"""Only packaged builds delegate updates and sign-in to Windows."""
from pathlib import Path
import subprocess
import sys

HELPER = Path(sys.executable).with_name("ExerfriesPackage.exe")


def packaged():
    if not getattr(sys, "frozen", False) or not HELPER.is_file():
        return False
    import ctypes
    length = ctypes.c_uint()
    return ctypes.windll.kernel32.GetCurrentPackageFullName(ctypes.byref(length), None) == 122


def command(action):
    try:
        return subprocess.check_output([str(HELPER), action], creationflags=subprocess.CREATE_NO_WINDOW,
                                       timeout=15, text=True).strip()
    except (OSError, subprocess.SubprocessError):
        return "Unavailable"


def update_message():
    if not packaged():
        return "Manual installation · Download updates from Streamlabs → Auto count."
    return {
        "Available": "Update available · Quit the counter and reopen it to let Windows update.",
        "Required": "Update required · Quit and reopen the counter.",
        "NoUpdates": "Up to date · Automatic updates via Windows App Installer.",
        "NoFeed": "Automatic updates unavailable · Install from the .appinstaller link.",
    }.get(command("update"), "Could not check for updates. Check your connection and try again.")
