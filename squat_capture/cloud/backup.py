"""Compatibility entry point for python -m squat_capture.cloud.backup."""
from squat_capture.cloud.storage.backup import backup, main


if __name__ == '__main__':
    main()
