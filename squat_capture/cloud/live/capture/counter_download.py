"""Build the Windows counter download from an explicit set of distribution files."""
from io import BytesIO
from zipfile import ZIP_DEFLATED, ZipFile

from squat_capture.shared.paths import CLOUD_STATIC, PROJECT_ROOT


COUNTER_MODULES = (
    '__init__', 'app', 'sync', 'session', 'camera', 'pose', 'detector', 'watcher',
    'preflight', 'tray', 'package', 'rehearsal', 'view', 'diagnostics',
)


def counter_archive():
    files = (
        'ExerfriesCameraTest.pyw', 'streamlabs_test.py', 'requirements-streamlabs-test.txt',
        'install_counter.py', *(f'streamlabs_counter/{name}.py' for name in COUNTER_MODULES),
    )
    data = BytesIO()
    with ZipFile(data, 'w', ZIP_DEFLATED) as archive:
        for name in files:
            archive.write(PROJECT_ROOT / 'scripts' / name, 'Exerfries/scripts/' + name)
        archive.write(CLOUD_STATIC / 'lift-rep.webp', 'Exerfries/static/cloud/lift-rep.webp')
        archive.write(PROJECT_ROOT / 'docs/streamlabs-camera-test.md', 'Exerfries/README.md')
    return data.getvalue()
