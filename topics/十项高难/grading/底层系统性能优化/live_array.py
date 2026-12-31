"""One array instance per role. Pairing and retry policy live in the caller."""
from functools import partial
import gc
import hashlib
import json
import math
import os
import time

import array_grade as grade
from array_cases.spec import width
from scoring import VERSIONS, check


def _clock():
    return max(1, math.ceil(time.clock_getres(time.CLOCK_MONOTONIC_RAW)*10**9)), os.sysconf("SC_PAGE_SIZE")


def _process(p, row, timeout, *, success):
    limits = p["limits"]
    check(limits["cpus"] == row["cpus"] and limits["cpu_max"] == "800000 100000"
          and limits["memory_bytes"] == row["memory_bytes"] and limits["swap_max"] == 0
          and limits["timeout_ns"] == timeout > 0, "array process limits differ")
    check(p["populated"] == 0 and p["swap_peak"] in (0, None), "array cgroup not clean")
    check(p["warm"] == {} and all(p["preheated"][k]["bytes"] > 0 and
          p["preheated"][k]["files"] > 0 for k in ("system", "artifact")),
          "incomplete array preheat evidence")
    dt = p["elapsed_ns"]
    check(all(type(p[k]) is int for k in ("elapsed_ns", "started_ns", "ended_ns",
                                          "tree_exit_ns", "peak_bytes", "returncode"))
          and p["started_ns"] <= p["tree_exit_ns"] <= p["ended_ns"] and p["peak_bytes"] >= 0
          and dt == p["ended_ns"] - p["started_ns"] and dt > 0,
          "invalid array process clock")
    if success:
        check(dt <= timeout and 0 < p["peak_bytes"] <= row["memory_bytes"] and
              not (p["returncode"] or p["timed_out"] or p["oom"]), "incomplete array process")
    return dt


def _verify_processes(row, trace, meta):
    processes = trace["processes"]
    ok = row["status"] == "valid"
    check(processes and trace["peak_source"] == "memory.peak", "missing array process records")
    elapsed = 0
    for j, proc in enumerate(processes):
        timeout = row["limit_ns"] - elapsed
        if j == 0:
            timeout = min(timeout, row["encode_limit_ns"])
        elapsed += _process(proc, row, timeout, success=ok)
    check(elapsed == trace["elapsed_ns"] == row["elapsed_ns"] and
          trace["encode_ns"] == processes[0]["elapsed_ns"] and
          trace["peak_bytes"] == max(p["peak_bytes"] for p in processes),
          "inconsistent array time or peak")
    # These extra processes have separate deadlines and never enter the primary totals.
    expected = grade.selected_versions(meta)
    audits = trace.get("audits", [])
    check(tuple(a["version"] for a in audits) == expected[:len(audits)],
          "unexpected snapshot sequence")
    for a in audits:
        check(len(a["processes"]) == 1 and a["limit_ns"] == grade.AUDIT_NS and
              a["saved_bytes"] == trace["sizes"][a["version"]] and
              a["checked_bytes"] == 4096 + 4*128*width(meta["type"]), "invalid snapshot evidence")
        passed = a["status"] == "valid"
        check(passed or (not ok and a["status"] == "invalid" and a.get("reason")),
              "failed snapshot in successful trace")
        dt = _process(a["processes"][0], row, grade.AUDIT_NS, success=passed)
        if passed:
            check(dt == a["elapsed_ns"], "inconsistent snapshot time")


def _verify_metrics(row, trace, meta, sessions):
    _verify_processes(row, trace, meta)
    if "error" in trace:
        # A protocol rejection may occur before the first complete commit.
        check(row["status"] == "invalid" and trace["error"] == row["reason"] and
              trace["error"] and "failure" in trace and "values" not in row,
              "unsubstantiated array failure")
        return
    sizes = trace["sizes"]
    check(sizes == row["sizes"] and all(type(n) is int and n >= 0 for n in sizes)
          and max(1, *sizes) == row["max_bytes"], "inconsistent archive sizes")
    reason = None
    if row["elapsed_ns"] > row["limit_ns"] or trace["encode_ns"] > row["encode_limit_ns"]:
        reason = "time limit"
    elif trace["peak_bytes"] > row["memory_bytes"]:
        reason = "memory limit"
    elif row["max_bytes"] > row["saved_bytes"]:
        reason = "committed length limit"
    if reason:
        check(row["status"] == "invalid" and row["reason"] == reason and "values" not in row,
              "inconsistent array limit violation")
        return
    check(row["status"] == "valid" and "reason" not in row, "missing array failure evidence")
    measured = grade.case_metrics(dict(meta, sessions=sessions), trace, row["tick_ns"], row["page_bytes"])
    check(all(row[k] == v for k, v in measured.items()), "array scores do not reproduce from trace")


def prepare(stage, *, out, kit, cases, cpus, settings, params):
    from runner import run as launch
    metas = grade.stage_cases(cases, stage)
    grade.validate_config(metas, settings)
    by_id = {m["id"]: m for m in metas}
    check("limits_ns" in settings and params["instances"].keys() ==
          {m["id"] for m in metas if not m["edge"]}, "incomplete array configuration")
    check(all(params.get(k) == v and settings.get(k) == v for k, v in VERSIONS.items()),
          "wrong array configuration version")
    host = grade._host(kit)
    runner = partial(launch, cpus=cpus)
    tick, page = _clock()

    def describe(ident, role):
        check(ident in by_id and role in ("candidate", "reference"), "invalid array instance or role")
        m = by_id[ident]
        check(not m["edge"] or role == "candidate", "edges have no reference")
        source = "Smax"
        if role == "reference":
            source = params["instances"][ident]["source"]
            check(source in ("P", "Smax"), "unknown array reference source")
        frozen = settings["F_bytes"][ident] if source == "Smax" else None
        saved, scratch, encoding = grade.limits(m, frozen)
        fields = {k: m[k] for k in ("id", "content_id", "raw_bytes", "family", "edge", "memory_bytes")}
        return dict(fields, **VERSIONS, task="array", stage=stage, role=role, cpus=cpus,
                    budget_source=source, saved_bytes=saved, work_bytes=scratch,
                    encode_limit_ns=encoding, limit_ns=settings["limits_ns"][ident],
                    tick_ns=tick, page_bytes=page, trace=ident+".json")

    def run(ident, role, folder):
        row = describe(ident, role)
        program = kit/"baseline" if role == "reference" else out
        reason = grade._measure_case(row, host, runner, program/"bin"/"array", cases,
                                     folder, row["limit_ns"], tick, page)
        if reason is None:
            row["status"] = "valid"
        else:
            row.update(status="invalid", reason=reason)
            gc.collect()
        row["trace_sha256"] = hashlib.sha256((folder/row["trace"]).read_bytes()).hexdigest()
        return row

    def verify(ident, role, folder, row):
        try:
            expected = describe(ident, role)
            check(all(row[k] == v for k, v in expected.items()), "wrong array input, role or budget")
            path = folder/expected["trace"]
            check(path.is_file() and not path.is_symlink(), "missing array trace")
            raw = path.read_bytes()
            check(hashlib.sha256(raw).hexdigest() == row["trace_sha256"], "array trace digest mismatch")
            # load_case already checked all three digests before issuing the requests.
            # Replay needs only the sealed operation sequence, not a second multi-GiB source.
            m = by_id[ident]
            data = (cases/ident/"sessions.json").read_bytes()
            check(hashlib.sha256(data).hexdigest() == m["sessions_sha256"],
                  "array session manifest changed")
            _verify_metrics(row, json.loads(raw), m, json.loads(data))
        except (OSError, KeyError, IndexError, TypeError, ArithmeticError, AttributeError) as exc:
            raise ValueError(f"{ident}: incomplete array evidence") from exc

    return run, verify
