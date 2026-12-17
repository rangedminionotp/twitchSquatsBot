"""Configure the Render container and run the production entry point."""

import os
from pathlib import Path

from squat_capture.cloud.preflight import main as preflight
from squat_capture.cloud.server import main as serve


def main():
    disk = Path('/var/data')
    mounts = Path('/proc/self/mountinfo').read_text().splitlines()
    if not any(line.split()[4] == str(disk) for line in mounts):
        raise SystemExit('Attach the persistent disk at /var/data before starting Exerfries.')

    data = disk / 'exerfries'
    backups = data / 'backups'
    service_id = 10001
    os.umask(0o077)
    for directory in (data, backups):
        directory.mkdir(mode=0o700, exist_ok=True)
        directory.chmod(0o700)
        os.chown(directory, service_id, service_id)

    # Keep the operator admitted even when new signups are paused.
    os.environ.setdefault('CLOUD_ALLOWED_USERS', os.environ.get('CLOUD_COMMUNITY_OWNER_ID', ''))
    os.environ.setdefault('CLOUD_PUBLIC_REGISTRATION', '1')
    os.environ.update(
        CLOUD_ORIGIN=os.environ.get('CLOUD_ORIGIN') or os.environ['RENDER_EXTERNAL_URL'],
        CLOUD_PORT=os.environ.get('PORT', '10000'),
        CLOUD_DEV='0',
        CLOUD_LOCAL_EVENTSUB='0',
        CLOUD_DATABASE=str(data / 'cloud.sqlite3'),
        CLOUD_BACKUP_DIRECTORY=str(backups),
    )
    os.setgroups([])
    os.setgid(service_id)
    os.setuid(service_id)
    preflight()
    from squat_capture.cloud.subscriber_report import run
    run(data / 'cloud.sqlite3')
    serve(bind_host='0.0.0.0')


if __name__ == '__main__':
    main()
