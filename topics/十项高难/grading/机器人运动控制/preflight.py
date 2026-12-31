"""Organizer infrastructure check only. No physics, commands or contestant submissions."""
import argparse
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parent))
from official import EVENTS, process_affinity
from isolated import MeetRuntime, controller_factory

STUB = r"""
from pathlib import Path
import ctypes
import os
import sys
import numpy
import scipy.linalg
import mujoco

def reset(event, course):
    assert Path("../sports/data/rules.md").is_file()
    marker = Path(os.environ["TMP"]) / "probe.txt"
    with marker.open("x") as f:
        f.write(event)
    library = Path(sys.prefix) / "Lib/os.py"
    assert library.is_file()
    current, available = ctypes.c_size_t(), ctypes.c_size_t()
    assert ctypes.windll.kernel32.GetProcessAffinityMask(
        ctypes.c_void_p(-1), ctypes.byref(current), ctypes.byref(available))
    assert current.value == course["mask"]
    for filename, mode in ((course["private"], "r"), ("controller.py", "a"),
                           ("../sports/data/rules.md", "a"), (library, "a")):
        try:
            f = open(filename,mode)
        except PermissionError:
            continue
        f.close()
        raise AssertionError(filename)
    print(event, numpy.__version__, scipy.__version__, mujoco.__version__, hex(current.value),
          "probe file denied, submission, SDK and Python read-only",flush=True)

def step(observation):
    raise AssertionError("No competition or movement is part of this check")
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mask", type=int, default=process_affinity())
    mask = parser.parse_args().mask
    if mask <= 0 or mask & ~process_affinity():
        parser.error("Select a nonempty subset of the available logical processors")
    with TemporaryDirectory(prefix="sports-probe-") as folder:
        root = Path(folder)
        private = root/"private.txt"
        private.write_text("marker", encoding="utf8")
        answer = root/"answer"
        answer.mkdir()
        (answer/"controller.py").write_text(STUB,encoding="utf8")
        profiles = set()
        with MeetRuntime(len(EVENTS)) as runtime:
            for event in EVENTS:
                log = root / (event + ".log")
                try:
                    with runtime.container(answer, mask) as box:
                        if box.sidstr in profiles:
                            raise RuntimeError("Reused profile")
                        profiles.add(box.sidstr)
                        with controller_factory(box)(box.answer, log) as child:
                            child.reset({"event":event,"mask":mask,"private":str(private)})
                    if box.tmp.exists() or box.answer.exists():
                        raise RuntimeError("Event files were not removed")
                finally:
                    if log.exists():
                        print(log.read_text(encoding="utf8",errors="replace")[-2048:])
    print("OK: isolated initialization only")


if __name__ == "__main__":
    main()
