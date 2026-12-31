"""Create or replay a judge-only pack. Run python3 -m array_cases from the scoring folder."""

import argparse
from pathlib import Path
import shutil
import subprocess

from . import list_cases, load_case
from .freeze import freeze
from .prepare import DEFAULT_DATA, initialise, raw_inputs
from .reference import replay


def snapshot(output, datasets):
    recipe = output / "recipe" / "array_cases"
    recipe.mkdir(parents=True)
    src = Path(__file__).resolve().parent
    for path in [*src.glob("*.py"), src/"source.cpp"]:
        shutil.copyfile(path, recipe / path.name)
    compiler = subprocess.check_output(["g++", "--version"])
    (recipe.parent/"compiler.txt").write_bytes(compiler)
    data = output / "recipe" / "datasets"
    data.mkdir()
    for name in ["CThead.tar.gz", "CThead.info", "Announcement", "README.md", "verify.py"]:
        shutil.copyfile(datasets/name, data/name)


def verify(output, capture=None, case=None):
    ids = [case] if case else list_cases(output)
    nr = nb = nc = 0
    for ident in ids:
        r,b,c = replay(load_case(output, ident), capture)
        nr,nb,nc = nr+r, nb+b, nc+c
        print(ident, "verified", r, b, c, flush=True)
    print(f"cases={len(ids)} reads={nr} bytes={nb} commits={nc}", flush=True)


def build(root, keys, split, scale, datasets):
    name = f"{split}-{scale}"
    output = root/name
    key = (keys/name).read_bytes()
    if len(key) != 32 or split != "dev" and scale == "mini":
        raise ValueError("invalid key or scale")
    if output.exists():
        raise FileExistsError(output)
    tmp = root/("." + name + ".partial")
    tmp.mkdir(parents=True, mode=0o700)
    raw_inputs(tmp, split, scale, key, datasets)
    freeze(tmp, split, scale, key)
    verify(tmp)
    snapshot(tmp, datasets)
    tmp.rename(output)


def stage(pack, destination):
    """Prepare once on a private ext4 volume, outside timed runs and contestant mounts."""
    if destination.exists():
        raise FileExistsError(destination)
    tmp = destination.with_name("." + destination.name + ".partial")
    tmp.mkdir(parents=True, mode=0o700)
    if tmp.stat().st_mode & 0o077:
        raise PermissionError("staging requires a private directory on a Linux filesystem")
    for name in ("manifest.json", "CThead.info", "Announcement", "README.md"):
        shutil.copyfile(pack/name, tmp/name)
    for ident in list_cases(tmp):
        (tmp/ident).mkdir()
        for name in ("source.raw", "sessions.json", "patches.raw"):
            shutil.copyfile(pack/ident/name, tmp/ident/name)
    verify(tmp)
    tmp.rename(destination)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    setup = commands.add_parser("init", help="create missing independent keys for a new private root")
    setup.add_argument("root", type=Path)
    make = commands.add_parser("build", help="create and verify a new pack from an existing key")
    make.add_argument("root", type=Path)
    make.add_argument("--keys", type=Path, help="key directory, defaults to ROOT/keys")
    make.add_argument("--datasets", type=Path, default=DEFAULT_DATA)
    make.add_argument("--split", choices=["dev", "holdout", "formal"], required=True)
    make.add_argument("--scale", choices=["mini", "full"], required=True)
    check = commands.add_parser("verify", help="replay frozen versions and optionally check output bytes")
    check.add_argument("pack", type=Path)
    check.add_argument("--case")
    check.add_argument("--capture", type=Path)
    copy = commands.add_parser("stage", help="pre-copy and verify inputs on private ext4 storage")
    copy.add_argument("pack", type=Path)
    copy.add_argument("destination", type=Path)
    args = parser.parse_args()
    if args.action == "init":
        initialise(args.root)
    elif args.action == "build":
        build(args.root, args.keys or args.root/"keys", args.split, args.scale, args.datasets)
    elif args.action == "stage":
        stage(args.pack, args.destination)
    else:
        verify(args.pack, args.capture, args.case)


if __name__ == "__main__":
    main()
