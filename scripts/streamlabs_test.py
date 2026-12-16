"""Start Exerfries with local counting and optional live sync, or run an offline self-test."""
import argparse
import asyncio
from pathlib import Path
import sys


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--self-test", action="store_true")
    cli.add_argument("--login", action="store_true", help=argparse.SUPPRESS)
    args = cli.parse_args()
    if getattr(sys, "frozen", False):
        base = Path(sys._MEIPASS)
    else:
        base = Path(__file__).resolve().parents[1] / ".test-data/streamlabs"
        for folder in ("helper-deps", "native-deps"):
            if (base / folder).is_dir():
                sys.path.insert(0,str(base / folder))
    from streamlabs_counter import app
    if getattr(sys, "frozen", False):
        from streamlabs_counter import bridge as camera
    else:
        from streamlabs_counter import camera
    model = base / "pose_landmarker_lite.task"
    if args.self_test:
        asyncio.run(camera.self_test(model))
        app.self_test()
    else:
        app.run(model, args.login, camera)


if __name__ == "__main__":
    main()
