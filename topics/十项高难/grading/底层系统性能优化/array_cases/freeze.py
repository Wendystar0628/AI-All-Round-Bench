"""Build and validate all per-version answers before staging an input pack."""

from hashlib import sha256
import platform

from . import canonical, source_bytes
from .reference import Reference
from .spec import FORMAT, MIB, SNAPSHOT_WINDOWS, inventory
from .trace import Stream, trajectory


def seal(output, key, m):
    path = output / m["id"]
    n = m["raw_bytes"]
    source = source_bytes(path/"source.raw", n)
    m["source_sha256"] = sha256(source).hexdigest()
    ref = Reference(m, source)
    digest = sha256()
    version = reads = total = changes = whole = 0
    sessions = []
    m["snapshot_versions"] = []
    if m["stage"] == "U" and not m["edge"]:
        rng = Stream(key, m, "snapshot", 0)
        m["snapshot_versions"] = [window[rng.below(len(window))] for window in SNAPSHOT_WINDOWS]
    with (path/"patches.raw").open("wb") as f:
        for requests in trajectory(key, m, ref):
            session = []
            for req in requests:
                session.append(req)
                if req["op"] == "commit":
                    patches = req["patches"]
                    batch = sum(len(p["data"]) for p in patches)
                    if not 1 <= len(patches) <= 256 or batch > 8*MIB:
                        raise ValueError("bad commit size")
                    ref.apply(patches)
                    for p in patches:
                        data = p.pop("data")
                        if len(data) != m["patch_bytes"]:
                            raise ValueError("bad update length")
                        digest.update(data)
                        f.write(data)
                    changes += batch
                    version += 1
                else:
                    data = ref.answer(req)
                    req["answer_sha256"] = sha256(data).hexdigest()
                    total += len(data)
                    reads += 1
                    whole += (len(data) == n and req["op"] == "read")
                if req["version"] != version:
                    raise ValueError("bad request version")
            if not session:
                raise ValueError("empty session")
            sessions.append(session)
    if not (version == m["commits"] <= 64 and 0 < whole == len(sessions) <= 5
            and reads <= 8192 and total <= 8*n+64*MIB
            and changes <= min(64*MIB,(n+7)//8+MIB)):
        raise ValueError("per-case workload exceeds task limits")
    raw = canonical(sessions)
    (path/"sessions.json").write_bytes(raw)
    m.update(sessions_sha256=sha256(raw).hexdigest(), patches_sha256=digest.hexdigest(),
             read_bytes=total, reads=reads, replaced_bytes=changes, reopens=len(sessions))
    m["content_id"] = sha256(canonical(m)).hexdigest()


def freeze(output, split, scale, key):
    import ssl

    cases = list(inventory(split, scale))
    for m in cases:
        seal(output, key, m)
        print(m["id"], "sealed", flush=True)
    for stage in "CRLUM":
        members = [m for m in cases if m["stage"] == stage]
        if len(members) > 8 or sum(m["raw_bytes"] for m in members) > 6144*MIB:
            raise ValueError("stage too large")
    manifest = dict(format=FORMAT, split=split, scale=scale, cases=cases, python=platform.python_version(),
                    crypto=ssl.OPENSSL_VERSION)
    (output/"manifest.json").write_bytes(canonical(manifest) + b"\n")
