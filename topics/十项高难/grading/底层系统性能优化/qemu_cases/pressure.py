"""Observe the trusted QEMU's S translation cache in a separate, unscored boot."""
import argparse
from collections import Counter
import json
from pathlib import Path
import re
import socket
import tempfile

import generate
import oracle
import packages

BASE = 0x200000000
STEP = 0x2000000


def visits(seeds, holdout, quick):
    """Yield the expected dynamic function visits, never the QEMU TB count."""
    unit = 128 if quick else 4096
    sizes = []
    for turn, salt in enumerate(seeds, 1):
        hot = not (salt & 1)
        blocks = (5, 5, 9, 9, 3 if hot else 9, 3 if hot else 9, 7 if hot else 3, 3)[turn-1]
        sizes.append(blocks * unit)
        called = cold = 0
        for g in range(10):
            first = (g < blocks if turn <= 2 else
                     ((g+1)*blocks+5)//10 != (g*blocks+5)//10)
            for j in range(unit):
                gen = turn - 1
                if first:
                    index = cold
                    cold += 1
                else:
                    if turn > 2:
                        gen = (4 if turn > 6 and g < 8 else 0) + (called // 8) % 2
                    index = ((salt >> 12)*2 + (called & ~1)*(251 if holdout else 131)) % sizes[gen]
                    index += called % 2
                    called += 1
                rewritten = (turn >= 4 and gen < 2 and index//2 % 4 == seeds[gen]//256 % 4)
                yield turn, gen, index, first, rewritten


def monitor(address):
    """Query only the local trusted diagnostic machine, never an answer."""
    with socket.socket(socket.AF_UNIX) as sock:
        sock.settimeout(10)
        sock.connect(str(address))
        with sock.makefile("rwb") as channel:
            if "QMP" not in json.loads(channel.readline()):
                raise RuntimeError("expected QMP")
            for request in ({"execute": "qmp_capabilities"},
                            {"execute": "human-monitor-command",
                             "arguments": {"command-line": "info jit"}}):
                channel.write(json.dumps(request).encode() + b"\r\n")
                channel.flush()
                while True:
                    value = json.loads(channel.readline())
                    if "return" in value:
                        break
                    if "error" in value:
                        raise RuntimeError(value)
            return value["return"]


def sample(file, case, holdout, quick):
    counts = Counter()
    for row in file.read_text().splitlines():
        m = re.match(r"\s*0x([a-f0-9A-F]+):", row)
        if not m:
            continue
        generation, offset = divmod(int(m[1], 16) - BASE, STEP)
        if 0 <= generation < 8 and offset % 32 == 0 and offset < 4096:
            counts[generation, offset//32] += 1
    seeds = [oracle.seed(x["nonce"]) for x in case["rounds"]]
    calls, changed, across = Counter(), Counter(), Counter()
    for turn, gen, index, first, edited in visits(seeds, holdout, quick):
        if index < 128:
            calls[gen, index] += 1
            changed[gen, index] += edited
            across[gen] += turn > gen+1
    results = []
    for generation in range(len(seeds)):
        ids = [(generation, i) for i in range(128)]
        missing = [i for _, i in ids if not counts[generation, i]]
        if missing:
            raise ValueError(f"no disassembly for generation {generation + 1}: {missing}")
        # Log events are not a cache-hit oracle. Speculation, invalidation
        # inside a page and retranslation can make the counts diverge.
        results.append(dict(generation=generation+1, first=128,
                            revisits=sum(calls[i] - 1 for i in ids),
                            rewritten_visits=sum(changed[i] for i in ids),
                            cross_round_visits=across[generation],
                            translations=sum(counts[i] for i in ids),
                            translated_again=sum(counts[i] > 1 for i in ids)))
    return results


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--case", choices=("S1", "S2"), default="S1")
    for name in ("kit", "baseline", "cache", "suite", "out"):
        p.add_argument("--" + name, required=True, type=Path)
    opt = p.parse_args()
    manifest = json.loads((opt.suite / "manifest.json").read_text())
    case, = [row for row in manifest["cases"] if row["id"] == opt.case]
    quick = manifest["suite"] == "smoke"
    holdout = manifest["suite"] == "holdout"
    opt.out.mkdir(parents=True, exist_ok=False)
    guest = generate.kit_module(opt.kit)
    with tempfile.TemporaryDirectory(prefix="trusted-jit-") as root:
        tmp = Path(root)
        tree, sysroot, log = tmp / "tree", tmp / "cross", tmp / "jit.log"
        packages.extract(opt.cache, packages.index(opt.cache), sysroot, packages.CORE)
        for directory in ("tmp", "proc", "dev"):
            (tree / directory).mkdir(parents=True)
        generate.build(tree, sysroot, "S", case["variant"], quick, holdout,
                       flags_extra=[f"-DDIAGNOSTIC_BASE={BASE}ull"])
        disk, address = tmp / "diag.raw", tmp / "monitor.sock"
        guest.make_disk(tree, disk)
        filters = ",".join(f"{BASE + STEP*i:#x}+0x1000" for i in range(len(case["rounds"])))
        options = ["-qmp", f"unix:{address},server=on,wait=off",
                   "-D", str(log), "-d", "in_asm", "-dfilter", filters]
        def after(turn):
            (opt.out / f"jit-{turn}.txt").write_text(monitor(address))
        generate.boot(guest, opt, case, disk, options=options, on_step=after)
        if log.stat().st_size > 8 << 20:
            raise ValueError("unexpected trace volume")
        (opt.out / "jit.log").write_bytes(log.read_bytes())
        rows = sample(log, case, holdout, quick)
        (opt.out / "sample.json").write_text(json.dumps(rows, indent=2) + "\n")
        print(rows)


if __name__ == "__main__":
    main()
