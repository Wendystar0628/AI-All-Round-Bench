"""Read sealed judge inputs. No compiler, key, generator or NumPy is needed for scoring."""

from hashlib import sha256
import json
import os
from pathlib import Path

from .spec import FORMAT, MIB, SNAPSHOT_WINDOWS, inventory


def canonical(item):
    return json.dumps(item, sort_keys=True, separators=(",", ":"), allow_nan=False).encode("ascii")


def _manifest(root):
    manifest = json.loads((Path(root)/"manifest.json").read_bytes())
    if type(manifest.get("format")) is not int or manifest["format"] != FORMAT:
        raise ValueError("旧版或未知数组输入格式，须重新制卷并标定预算")
    specs = list(inventory(manifest["split"], manifest["scale"]))
    if [m["id"] for m in specs] != [m["id"] for m in manifest["cases"]]:
        raise ValueError("incomplete inventory")
    for spec, m in zip(specs, manifest["cases"]):
        if not spec.items() <= m.items():
            raise ValueError("wrong case metadata")
        windows = SNAPSHOT_WINDOWS if spec["stage"] == "U" and not spec["edge"] else ()
        snapshots = m.get("snapshot_versions")
        if (not isinstance(snapshots, list) or len(snapshots) != len(windows)
                or any(type(v) is not int or v not in window for v,window in zip(snapshots,windows))):
            raise ValueError("wrong persistence check versions")
        body = {k:v for k,v in m.items() if k != "content_id"}
        if sha256(canonical(body)).hexdigest() != m["content_id"]:
            raise ValueError("case metadata digest mismatch")
    return manifest


def list_cases(root, stage=None):
    return [m["id"] for m in _manifest(root)["cases"] if stage is None or m["stage"] == stage]


def metadata(root, case_id):
    for m in _manifest(root)["cases"]:
        if m["id"] == case_id:
            return m
    raise KeyError(case_id)


def source_bytes(path, n):
    data = bytearray(n)
    with path.open("rb") as f:
        if f.readinto(data) != n or f.read(1):
            raise ValueError("bad source length")
        # The case owns an anonymous buffer. Avoid keeping a second 5 GiB copy in page cache.
        if n >= 1<<30 and hasattr(os, "posix_fadvise"):
            os.posix_fadvise(f.fileno(), 0, 0, os.POSIX_FADV_DONTNEED)
    return data


def load_case(root, case_id, saved_bytes=None):
    """Return the array_host.run_case input. The caller owns and may update the source."""
    m = metadata(root, case_id)
    path = Path(root)/case_id
    n = m["raw_bytes"]
    p = n + (n+7)//8 + 8*MIB
    budget = p if saved_bytes is None else saved_bytes
    if type(budget) is not int or not (n+7)//8 <= budget <= p or m["stage"] == "C" and budget != p:
        raise ValueError("bad saved_bytes")
    data = source_bytes(path/"source.raw", n)
    if sha256(data).hexdigest() != m["source_sha256"]:
        raise ValueError("source digest mismatch")
    raw = (path/"sessions.json").read_bytes()
    if sha256(raw).hexdigest() != m["sessions_sha256"]:
        raise ValueError("request digest mismatch")
    sessions = json.loads(raw)
    digest = sha256()
    with (path/"patches.raw").open("rb") as f:
        for session in sessions:
            for req in session:
                for patch in req.get("patches", []):
                    patch["data"] = f.read(m["patch_bytes"])
                    if len(patch["data"]) != m["patch_bytes"]:
                        raise ValueError("missing patch")
                    digest.update(patch["data"])
        if f.read(1) or digest.hexdigest() != m["patches_sha256"]:
            raise ValueError("patch digest mismatch")
    return dict(m, source=data, sessions=sessions, saved_bytes=budget)
