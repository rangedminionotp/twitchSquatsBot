"""Run explicitly after extracting the Windows companion ZIP. No camera access."""
from hashlib import sha256
from pathlib import Path
import subprocess
import sys
from urllib.request import urlopen

MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'
EXPECTED = '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a'


def install():
    if sys.platform != 'win32' or sys.version_info[:2] != (3, 12) or sys.maxsize < 2**32:
        raise RuntimeError('Use Python 3.12 x64 for Windows.')
    here = Path(__file__).resolve().parent
    stage = here.parent / '.test-data/streamlabs'
    stage.mkdir(parents=True,exist_ok=True)
    target = stage/'pose_landmarker_lite.task'
    if not target.is_file() or sha256(target.read_bytes()).hexdigest()!=EXPECTED:
        with urlopen(MODEL,timeout=45) as stream:
            data = stream.read(10_000_000)
        if sha256(data).hexdigest()!=EXPECTED:
            raise RuntimeError('Unexpected model checksum.')
        target.write_bytes(data)
    subprocess.run([sys.executable,'-m','pip','install','--only-binary=:all:','--upgrade',
                    '--target',str(stage/'native-deps'),'-r',str(here/'requirements-streamlabs-test.txt')],check=True)
    subprocess.run([sys.executable,str(here/'streamlabs_test.py'),'--self-test'],check=True)


if __name__ == '__main__':
    try:
        install()
    except Exception as exc:
        print(exc)
        input('Setup failed. Press Enter to exit.')
        sys.exit(1)
    input('Ready. Press Enter and open ExerfriesCameraTest.pyw.')
