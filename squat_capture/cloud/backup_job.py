"""Compatibility entry point for python -m squat_capture.cloud.backup_job."""
from squat_capture.cloud.storage.backup_job import main, run_backup


if __name__ == '__main__':
    main()
