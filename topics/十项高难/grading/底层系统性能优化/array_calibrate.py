"""Select an array storage reference under P, then verify from scratch under Smax."""

import argparse
import json
import os
import re
import shutil
import subprocess
from math import prod
from pathlib import Path

from array_grade import CASES, run_stage, stage_cases, validate_config, write_json
from scoring import VERSIONS


# A small reproducible development sweep. Supply additional tuned builds with --candidate.
VARIANTS = {
    # KiB, codec, level, filter, threads
    "lz4": (32, "LZ4", 1, "SHUFFLE", 1),
    "lz4-threads": (256, "LZ4", 1, "SHUFFLE", 4),
    "zstd-fast": (64, "ZSTD", 1, "SHUFFLE", 2),
    "zstd-bits": (256, "ZSTD", 3, "BITSHUFFLE", 4),
    "zstd-plain": (1024, "ZSTD", 5, "NOSHUFFLE", 8),
    "blosclz": (128, "BLOSCLZ", 3, "SHUFFLE", 1),
}


def build_variant(kit, work, name):
    block, codec, level, filt, threads = VARIANTS[name]
    out = work/"variants"/name
    answer = work/"answers"/name
    (answer/"src").mkdir(parents=True)
    shutil.copyfile(kit/"src"/"array.cpp", answer/"src"/"array.cpp")
    # Keep a complete source entry for the same configuration in the paired clean builds.
    (answer/"build.sh").write_text(f"""#!/bin/bash
set -euo pipefail
mkdir -p "$1/bin"
sdk="$KIT_DIR/sdk"
exec g++ -std=c++17 -O3 -DNDEBUG -I "$sdk" -I "$KIT_DIR/src/c-blosc2-3.9.2/include" \\
    -DAR_BLOCK_BYTES={block*1024} -DAR_CODEC=BLOSC_{codec} -DAR_LEVEL={level} \\
    -DAR_FILTER=BLOSC_{filt} -DAR_THREADS={threads} src/array.cpp \\
    "$sdk/libarray_driver.a" "$sdk/libblosc2.a" -pthread -ldl -lm -o "$1/bin/array"
""", encoding="utf-8")
    subprocess.run(["/bin/bash", "./build.sh", out], cwd=answer,
                   env=dict(os.environ, KIT_DIR=str(kit)), check=True)
    return out


def select_reference(metas, runs):
    # Equal N per case across builds, so compare products exactly. Ties keep input order.
    valid = [name for name, r in runs.items() if r["status"] == "valid"]
    if not valid:
        raise ValueError("no complete reference under P")
    expected = [(m["id"], m["content_id"], m["edge"]) for m in metas]
    for name in valid:
        row = runs[name]
        if (row.get("task") != "array" or row.get("stage") != metas[0]["stage"]
                or [(c["id"], c["content_id"], c["edge"]) for c in row["cases"]] != expected):
            raise ValueError("storage reference does not match inputs")
    name = min(valid, key=lambda k: prod(r["max_bytes"] for r in runs[k]["cases"] if not r["edge"]))
    config = {
        **VERSIONS,
        "split": metas[0]["split"], "scale": metas[0]["scale"], "reference": name,
        "F_bytes": {r["id"]: r["max_bytes"] for r in runs[name]["cases"]},
        "content_ids": {m["id"]: m["content_id"] for m in metas},
    }
    validate_config(metas, config)
    return config


def calibrate(stage, *, kit, cases, work, cpus, candidates):
    def sweep(phase, config):
        runs = {}
        for name, out in candidates.items():
            path = work/stage/phase/name
            path.mkdir(parents=True)
            row = run_stage(stage, kit=kit, cases=cases, out=out, work=path,
                            cpus=cpus, calibration=config)
            write_json(path/"stage.json", row)
            runs[name] = row
            print(stage, phase, name, row["status"], row["elapsed_ns"],
                  row.get("reason", ""), flush=True)
        return runs

    metas = stage_cases(cases, stage)
    config = select_reference(metas, sweep("P", None))
    verified = sweep("Smax", config)
    if verified[config["reference"]]["status"] != "valid":
        raise ValueError("selected reference failed with final budgets")
    write_json(work/stage/"config.json", config)
    return config


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cases", required=True, type=Path, help="single frozen split directory")
    parser.add_argument("--kit", required=True, type=Path, help="prepared projects/array/kit")
    parser.add_argument("--work", required=True, type=Path, help="fresh output directory")
    parser.add_argument("--cpus", default="0,2,4,6,8,10,12,14")
    parser.add_argument("--stages", default="CRLUM")
    parser.add_argument("--variants", action="store_true",
                        help="also build and screen six codec configurations")
    parser.add_argument("--candidate", action="append", default=[], metavar="NAME=OUT",
                        help="additional trusted build including bin/array, in tie-break order")
    args = parser.parse_args()
    if (not args.stages or len(set(args.stages)) != len(args.stages)
            or not set(args.stages) <= CASES.keys()):
        parser.error("invalid or repeated stage")
    kit, cases, work = (p.resolve() for p in (args.kit, args.cases, args.work))
    candidates = {"baseline": kit/"baseline"}
    for entry in args.candidate:
        name, sep, path = entry.partition("=")
        if (not sep or not path or not re.fullmatch("[A-Za-z0-9_-]+", name)
                or name in candidates or (args.variants and name in VARIANTS)):
            parser.error("expected a unique NAME=OUT")
        candidates[name] = Path(path).resolve()
    work.mkdir(parents=True, exist_ok=True)
    if any(work.iterdir()):
        parser.error("use a fresh work directory")
    if args.variants:
        for name in VARIANTS:
            candidates[name] = build_variant(kit, work, name)
    for out in candidates.values():
        if not (out/"bin"/"array").is_file():
            parser.error(f"missing {out}/bin/array")
    write_json(work/"inputs.json", dict(kit=str(kit), cases=str(cases), cpus=args.cpus,
                                       candidates={k: str(v) for k, v in candidates.items()}))
    failures = {}
    for stage in args.stages:
        try:
            calibrate(stage, kit=kit, cases=cases, cpus=args.cpus, work=work, candidates=candidates)
        except ValueError as exc:
            failures[stage] = str(exc)
            print(stage, "uncalibrated", exc, flush=True)
    if failures:
        raise SystemExit(json.dumps(failures, ensure_ascii=False))


if __name__ == "__main__":
    main()
