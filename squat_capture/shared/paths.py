"""Runtime asset locations, independent of feature package depth and working directory."""
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
STATIC_ROOT = PROJECT_ROOT / "static"
CLOUD_STATIC = STATIC_ROOT / "cloud"
