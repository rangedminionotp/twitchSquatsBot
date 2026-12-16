"""Video-only, shared Windows reader for the packaged app. Frames stay in pipes."""
import asyncio
import base64
from contextlib import asynccontextmanager
from pathlib import Path
import struct
import subprocess

from .pose import Pose

READER = Path(__file__).with_name("ExerfriesReader.exe")


def run_worker(job):
    asyncio.run(job())


async def cameras():
    result = await asyncio.to_thread(
        subprocess.check_output, [READER, "list"], timeout=10,
        creationflags=subprocess.CREATE_NO_WINDOW)
    names = (line.split("\t", 1) for line in result.decode("utf-8-sig").splitlines() if "\t" in line)
    return [(base64.b64decode(key).decode(), name) for key, name in names]


async def read_frame(stream):
    import numpy as np
    width, = struct.unpack("<i", await stream.readexactly(4))
    if not width:
        return None
    height, = struct.unpack("<i", await stream.readexactly(4))
    if not (0 < width <= 8192 and 0 < height <= 8192):
        raise OSError("Invalid camera size")
    raw = await stream.readexactly(width * height * 4)
    pixels = np.frombuffer(raw, dtype=np.uint8).reshape(height, width, 4)
    return np.ascontiguousarray(pixels[:, :, 2::-1])


@asynccontextmanager
async def shared_reader(device_id):
    proc = await asyncio.create_subprocess_exec(
        READER, "read", stdin=subprocess.PIPE, stdout=subprocess.PIPE,
        creationflags=subprocess.CREATE_NO_WINDOW)

    def request():
        proc.stdin.write(b"frame\n")
        return asyncio.create_task(read_frame(proc.stdout))

    task = None
    try:
        proc.stdin.write(base64.b64encode(device_id.encode()) + b"\n")
        task = request()

        def read():
            nonlocal task
            if not task.done():
                return None
            try:
                value = task.result()
            except (EOFError, ConnectionError) as exc:
                raise OSError("Camera closed") from exc
            task = request()
            return value

        yield read
    finally:
        if task:
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
        proc.stdin.close()
        try:
            await asyncio.wait_for(proc.communicate(), 2)
        except (TimeoutError, ConnectionError):
            if proc.returncode is None:
                proc.kill()
            await proc.wait()


async def self_test(model):
    import numpy as np
    if not READER.is_file():
        raise FileNotFoundError(READER)
    raw = struct.pack("<ii8B", 2, 1, 10, 20, 30, 255, 40, 50, 60, 255)
    stream = asyncio.StreamReader()
    stream.feed_data(raw)
    stream.feed_eof()
    assert (await read_frame(stream)).tolist() == [[[30, 20, 10], [60, 50, 40]]]
    pose = Pose(model)
    try:
        assert pose.angle(np.zeros((240, 320, 3), dtype=np.uint8), 1.0) is None
    finally:
        pose.close()
