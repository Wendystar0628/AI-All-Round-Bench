"""Re-hash private ext4 images and canonical host results, without booting."""
import argparse
import hashlib
import json
from pathlib import Path
import struct
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from qemu_grade import manifest, verified
from generate import identity


def check_suite(root, truth, seen):
    data = manifest(root)
    suite = data["suite"]
    if suite == "diagnostic":
        raise ValueError("use the actual complete suite")
    seed = bytes.fromhex((root / "seed.txt").read_text())
    disk_size = raw_size = rounds = 0
    disks = {}
    common = None
    for case in data["cases"]:
        name = case["id"]
        stem, key, challenges = identity(seed, suite, name)
        if case["disk"] != stem + ".raw" or len(case["rounds"]) != len(challenges):
            raise ValueError(f"wrong image or challenge count {name}")
        if name == "S1":
            common = case["rounds"][:4]
        if name == "S2" and common != case["rounds"][:4]:
            raise ValueError("unequal shared prefix")
        if int.from_bytes(key[:4], "little") != case["variant"]:
            raise ValueError(f"bad variant for {name}")
        if stem not in disks:
            disk = verified(root / case["disk"], case["disk_sha256"])
            disk_size += disk.stat().st_size
            disks[stem] = case["disk_sha256"]
        elif disks[stem] != case["disk_sha256"]:
            raise ValueError("paired image mismatch")
        previous = bytes(32)
        for i, row in enumerate(case["rounds"], 1):
            nonce = challenges[i-1]
            shared = name == "S2" and i <= 4
            if nonce != row["nonce"] or (nonce in seen) != shared:
                raise ValueError(f"bad or reused nonce for {name} {i}")
            seen.add(nonce)
            rounds += 1
            inner = hashlib.sha256()
            inner.update(i.to_bytes(4, "little"))
            inner.update(nonce.encode())
            inner.update(previous)
            inner.update(bytes([15, 0, 0, 0]))
            buffer = truth / suite / f"{name}-{i}.bin"
            raw_size += buffer.stat().st_size
            with buffer.open("rb") as source:
                for block in iter(lambda: source.read(65536), b""):
                    inner.update(block)
            previous = inner.digest()
            wire = struct.pack("<32s32sQ", nonce.encode(), previous, case["cpus"])
            if hashlib.sha256(wire).hexdigest() != row["sha256"]:
                raise ValueError(f"host result mismatch {name} {i}")
    return dict(suite=suite, cases=len(data["cases"]), rounds=rounds,
                disk_bytes=disk_size, result_bytes=raw_size)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--raw", type=Path, required=True)
    p.add_argument("suites", type=Path, nargs="+")
    options = p.parse_args()
    used = set()
    for directory in options.suites:
        print(json.dumps(check_suite(directory, options.raw, used)), flush=True)
