"""Grade the submitted placement with the official verifier and retain its raw height."""

import argparse
import hashlib
import json
import math
import subprocess
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEFAULT_VERIFY = (
    HERE.parents[2]
    / "statements"
    / "NP困难算法"
    / HERE.name
    / "nesting"
    / "tools"
    / "verify.exe"
)


def score_height(height, anchors, power):
    """Use the two fixed anchor heights without rounding either the height or score."""
    (full, full_score), (zero, zero_score) = anchors
    if not (
        math.isfinite(full) and math.isfinite(zero) and 0 < full < zero
        and (full_score, zero_score) == (100, 0)
        and power == 1.5
    ):
        raise ValueError("Invalid scoring configuration")
    if not math.isfinite(height):
        raise ValueError("Invalid height from verifier")
    if height <= full:
        return 100.0
    if height >= zero:
        return 0.0
    return 100.0 * ((zero - height) / (zero - full)) ** power


def grade(placement, verify=DEFAULT_VERIFY):
    verify = Path(verify).resolve()
    pins = json.loads((HERE / "generator/issued.json").read_bytes())
    raw = (HERE / "anchors.json").read_bytes()
    if hashlib.sha256(raw).hexdigest() != pins["anchors.json"]:
        raise RuntimeError("Scoring anchors do not match the released paper")
    for name, path in (("nesting/tools/verify.exe", verify),
                       ("nesting/chamber.json", verify.parents[1] / "chamber.json"),
                       ("nesting/parts_meta.json", verify.parents[1] / "parts_meta.json")):
        if hashlib.sha256(path.read_bytes()).hexdigest() != pins[name]:
            raise RuntimeError(f"Wrong nesting paper: {name}")
    table = json.loads(raw)
    anchors, power = table["anchors"], table["power"]
    with tempfile.TemporaryDirectory() as tmp:
        report = Path(tmp) / "report.json"
        proc = subprocess.run(
            [verify, Path(placement).absolute(), "--json", report],
            capture_output=True,
            text=True,
            errors="replace",
        )
        if not report.exists():
            if proc.returncode == 2 and "input error: placement file " in proc.stderr:
                return dict(
                    legal=False,
                    height_mm=None,
                    violations="unreadable placement",
                    score=0,
                )
            raise RuntimeError(
                proc.stderr.strip() or "Verifier did not produce a report"
            )
        data = json.loads(report.read_text(encoding="utf-8"))
    if data["part_count"] != 960:
        raise RuntimeError("Verifier returned another paper's part count")
    legal, height = data["legal"], data["height_mm"]
    if proc.returncode != (0 if legal else 1):
        raise RuntimeError("Verifier exit code and report disagree")
    score = score_height(height, anchors, power) if legal else 0
    return dict(
        legal=legal,
        height_mm=height,
        violations=", ".join(f"{key} {count}" for key, count in data["counts"].items()),
        score=score,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("placement", type=Path)
    parser.add_argument("--verify", type=Path, default=DEFAULT_VERIFY)
    parser.add_argument("--output", type=Path, help="Also save the unrounded grading report as UTF-8 JSON")
    args = parser.parse_args()
    if args.output and args.output.resolve() == args.placement.resolve():
        parser.error("Report and placement must be different files")
    data = json.dumps(grade(args.placement, args.verify), allow_nan=False)
    if args.output:
        args.output.write_text(data + "\n", encoding="utf-8")
    print(data)


if __name__ == "__main__":
    main()
