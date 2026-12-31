"""Offline only. Never copy this module or its output into a contestant bundle."""

from hashlib import sha256
import os
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory

from .spec import EDGE, inventory, prefix, width

DEFAULT_DATA = Path("/mnt/h/AI_OneShot_Model/.oneshot/tools/extreme-opt/array/datasets")
VOLUME_SHA256 = "939e91fbede8f3f5446af97eb9187b6f492ec287edd7fb5b0c24715aed334f80"


def initialise(root):
    keys = Path(root) / "keys"
    keys.mkdir(parents=True, mode=0o700, exist_ok=True)
    values = set()
    for name in ("dev-mini", "dev-full", "holdout-full", "formal-full"):
        path = keys / name
        if not path.exists():
            if (Path(root)/name).exists() or (Path(root)/("." + name + ".partial")).exists():
                raise ValueError("restore the existing pack's key from backup")
            with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as f:
                f.write(os.urandom(32))
        key = path.read_bytes()
        if len(key) != 32 or key in values:
            raise ValueError("invalid or duplicate key")
        values.add(key)


def raw_inputs(output, split, scale, key, datasets):
    with TemporaryDirectory(prefix="array-source-") as work:
        exe = Path(work) / "source"
        ct = Path(work) / "ct.raw"
        subprocess.run(["g++", "-O3", "-std=c++20", "-Wall", "-Wextra", "-Werror",
                        Path(__file__).with_name("source.cpp"), "-o", exe, "-l:libcrypto.so.3"],
                       check=True)
        subprocess.run(["python3", datasets / "verify.py", "--output", ct], check=True,
                       stdout=subprocess.DEVNULL)
        if sha256(ct.read_bytes()).hexdigest() != VOLUME_SHA256:
            raise ValueError("wrong CThead snapshot")
        for name in ("Announcement", "CThead.info", "README.md"):
            shutil.copyfile(datasets / name, output / name)
        for m in inventory(split, scale):
            dst = output / m["id"]
            dst.mkdir()
            with (dst / "source.raw").open("xb") as f:
                if m["edge"]:
                    words = b"".join(x.to_bytes(4, "little") for x in EDGE)
                    f.write((words * (1 + m["raw_bytes"] // len(words)))[:m["raw_bytes"]])
                else:
                    args = [exe, prefix(m), m["family"], str(width(m["type"])), ct, str(m["irregular_run"]),
                            *map(str, m["shape"])]
                    subprocess.run(args, input=key, stdout=f, check=True)
                if f.tell() != m["raw_bytes"]:
                    raise ValueError("source size mismatch")
            print(m["id"], "generated", m["raw_bytes"], flush=True)
