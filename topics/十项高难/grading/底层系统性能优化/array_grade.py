"""Array judge. Each call is one stage on an immutable build, with a fresh archive per case."""

import gc
import importlib.util
import json
import math
import os
import shutil
import time
from collections import defaultdict
from functools import partial
from statistics import geometric_mean

from scoring import VERSIONS
from array_validation import AUDIT_NS, run_case, selected_versions

MIB = 1 << 20
STAGE_NS = 120_000_000_000
CASES = dict(C=4, R=5, L=4, U=4, M=4)
BATCHES = dict(C=1, R=1, L=2, U=16, M=3)
DENOMINATOR = dict(R=16, L=2, U=4, M=8)
TIMES = {
    "C": (),
    "R": ("gather", "slice", "full"),
    "L": ("gather", "slice", "full", "encode", "commit"),
    "U": ("gather", "slice", "full", "commit"),
    "M": ("gather", "slice", "full", "encode", "commit"),
}


def limits(meta, frozen=None):
    """Committed, temporary and encoding ceilings, using integer arithmetic."""
    stage, n = meta["stage"], meta["raw_bytes"]
    eighth = (n + 7) // 8
    overhead = eighth + 8 * MIB
    saved = n + overhead
    if frozen is not None:
        if type(frozen) is not int or not 1 <= frozen <= saved:
            raise ValueError("invalid F_bytes")
        if stage != "C":
            d = DENOMINATOR[stage]
            saved = min(saved, max(eighth, frozen + (max(0, n-frozen) + d-1)//d))
            if meta["id"] == "U2":
                saved = max(n+128, min(saved, n+MIB))
    rate = (64 if stage == "C" else 32) * MIB
    return saved, saved + overhead, 10**9 + (n * 10**9 + rate-1)//rate


def _positive(value):
    if not math.isfinite(value) or value <= 0:
        raise ValueError("missing measurement or resolution too coarse")
    return value


def _interval(lo, mid, hi):
    return dict(lower=_positive(lo), samples=_positive(mid), upper=_positive(hi))


def _spread(value, error):
    return _interval(value-error, value, value+error)


def _requests(process, records, tick):
    """Charge startup, shutdown and gaps once. Derive durations from host timestamps."""
    count = len(records)
    previous = process["started_ns"]
    for r in records:
        if (not previous <= r["started_ns"] <= r["ended_ns"] <= process["ended_ns"]
                or r["raw_ns"] != r["ended_ns"] - r["started_ns"]):
            raise ValueError("inconsistent request clock")
        previous = r["ended_ns"]
    gap = process["elapsed_ns"] - sum(r["raw_ns"] for r in records)
    if not count or gap < 0:
        raise ValueError("incomplete session")
    for r in records:
        r["ns"] = r["raw_ns"] + gap/count
        # T_j has coefficients 1-1/m for its interval, 1/m for D, -1/m for all others.
        # Each duration has two clock endpoints. Enclose the perturbed derived intervals.
        r["resolution_ns"] = 2 * tick * (2 - 1/count)


def _tail_context(requests, index, stamps, sizes):
    stamp = stamps[index]
    return {
        "version": stamp["version"], "saved_bytes": sizes[stamp["version"]],
        "position": index, "indices": list(requests[index]["indices"]),
        "neighbors": stamps[max(0, index-1):index+2], "ns": stamp["ns"],
    }


def case_metrics(case, record, tick, page):
    if record["peak_source"] != "memory.peak":
        raise ValueError("missing cgroup memory.peak")
    processes = record["processes"]
    sessions = record["sessions"]
    stage = case["stage"]
    edge = case["edge"]
    batches = 64 if edge else BATCHES[stage]
    expected = 5 if edge or stage == "U" else batches + 1
    if (len(processes) != 1 + len(sessions) or len(sessions) != expected
            or len(record["sizes"]) != batches+1
            or record["elapsed_ns"] != sum(p["elapsed_ns"] for p in processes)
            or record["encode_ns"] != processes[0]["elapsed_ns"]
            or record["peak_bytes"] != max(p["peak_bytes"] for p in processes)):
        raise ValueError("incomplete archive, process or timing record")
    for p in processes:
        if p["ended_ns"] - p["started_ns"] != _positive(p["elapsed_ns"]):
            raise ValueError("inconsistent process clock")
        _positive(p["peak_bytes"])

    values = {"encode": _spread(record["encode_ns"], 2*tick),
              "peak": _spread(record["peak_bytes"], page)}
    snapshots = selected_versions(case)
    checks = record.get("audits", [])
    if tuple(a["version"] for a in checks) != snapshots:
        raise ValueError("missing or unexpected U snapshot check")
    for check in checks:
        version = check["version"]
        if (check["status"] != "valid" or check["saved_bytes"] != record["sizes"][version]
                or check["limit_ns"] != AUDIT_NS or not 0 < check["elapsed_ns"] <= AUDIT_NS
                or len(check["processes"]) != 1 or check["checked_bytes"] <= 0):
            raise ValueError("invalid U snapshot check")
    versions = defaultdict(lambda: defaultdict(list))
    tails = []
    version = 0
    rechecks_due = 0
    for i, (proc, requests, stamps) in enumerate(zip(processes[1:], case["sessions"], sessions, strict=True)):
        _requests(proc, stamps, tick)
        for j, (req, stamp) in enumerate(zip(requests, stamps, strict=True)):
            version += req["op"] == "commit"
            if (stamp["version"] != req["version"] or req["version"] != version
                    or stamp["kind"] != req["kind"] or stamp["op"] != req["op"]):
                raise ValueError("request trace does not match manifest")
            if edge or stage == "C":
                continue
            kind = req["kind"]
            if rechecks_due:
                if (kind != "recheck" or
                        (rechecks_due > 1 and (req["op"] != "gather" or len(req["indices"]) != 128))
                        or (rechecks_due == 1 and req["op"] != "read")):
                    raise ValueError("missing dedicated read after commit")
                rechecks_due -= 1
            elif kind == "recheck":
                raise ValueError("unexpected dedicated read")
            elif kind == "commit" and stage in "LUM":
                rechecks_due = 5
            if kind == "tail":
                if stage not in "LUM" or req["op"] != "gather" or len(req["indices"]) != 64:
                    raise ValueError("invalid reserved gather")
                tails.append((stamp, requests, j, stamps))
            versions[kind][version].append(stamp)
        if not edge and version != min((i+1) * (4 if stage == "U" else 1), batches):
            raise ValueError("incorrect reopen boundary")
    if version != batches or rechecks_due:
        raise ValueError("incomplete update sequence")

    result = {"values": values, "last_first": {}, "audits": checks}
    if edge or stage == "C":
        return result

    groups = {
        "gather": ["point", "g16", "g128"],
        "slice": ["frame", "line", "box"] + [f"axis{i}" for i in range(1, len(case["shape"]))],
        "full": ["full"], "commit": ["commit"] + (["recheck"] if stage in "LUM" else []),
    }
    ordinary = set(range(0, batches + 1, 4 if stage == "U" else 1))
    updates = set(range(1, batches + 1))
    if versions.keys() - {k for kinds in groups.values() for k in kinds} - {"tail"}:
        raise ValueError("unclassified request in transcript")
    for metric, kinds in groups.items():
        # Score the complete cost of the requests of this kind once. Each commit
        # and its reserved reads share one metric even across a process boundary.
        records = []
        for kind in kinds:
            by_version = versions[kind]
            if set(by_version) != (updates if metric == "commit" else ordinary):
                raise ValueError(f"unexpected {kind} coverage")
            records.extend(r for stamps in by_version.values() for r in stamps)
            first, last = by_version[min(by_version)], by_version[max(by_version)]
            result["last_first"][kind] = (math.fsum(r["ns"] for r in last) / len(last) /
                                          (math.fsum(r["ns"] for r in first) / len(first)))
        values[metric] = _spread(math.fsum(r["ns"] for r in records),
                                 math.fsum(r["resolution_ns"] for r in records))
    if stage in "LUM":
        if any(len(versions["tail"][v]) != 8 for v in range(batches+1)):
            raise ValueError("missing reserved gathers")
        samples = [_spread(s["ns"], s["resolution_ns"]) for s, *_ in tails]
        # Rank each endpoint independently, since resolution can change the top three.
        values["tail"] = {k: geometric_mean(sorted((x[k] for x in samples), reverse=True)[:3])
                          for k in samples[0]}
        _, requests, j, stamps = max(tails, key=lambda row: row[0]["ns"])
        result["slowest"] = _tail_context(requests, j, stamps, record["sizes"])
    return result


def storage_layers(rows, frozen=None):
    """Diagnostic only. fixed shares follow the data family, not measured lengths."""
    layers = defaultdict(list)
    for row in rows:
        if row["family"] == "N" or row["edge"]:
            continue
        n = row["raw_bytes"]
        layer = row["family"]
        layers[layer].append(row["max_bytes"]/n)
    return dict(layers)


def stage_metrics(stage, rows, config):
    main = [r for r in rows if not r["edge"]]
    aggregates = {}
    if stage in "CUM":
        layers = storage_layers(main, config["F_bytes"])
        aggregates["storage"] = geometric_mean(geometric_mean(v) for v in layers.values())
    result = {}
    for side in ("lower", "samples", "upper"):
        samples = aggregates.copy()
        for metric in TIMES[stage]:
            samples[metric] = [r["values"][metric][side] for r in main]
        if stage in "LUM":
            for metric in ("tail", "peak"):
                if metric == "peak" and stage == "U":
                    continue
                samples[metric] = geometric_mean(r["values"][metric][side] for r in main)
        result[side] = samples
    result["maxima"] = {"peak": max(r["values"]["peak"]["samples"] for r in main)}
    if stage in "LUM":
        result["maxima"]["tail"] = max(r["slowest"]["ns"] for r in main)
    return result


def write_json(file, obj):
    with file.open("x", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
        f.write("\n")


def _host(kit):
    spec = importlib.util.spec_from_file_location("array_host", kit/"sdk"/"array_host.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def stage_cases(cases, stage):
    from array_cases import list_cases, metadata
    ids = [f"{stage}{i}" for i in range(CASES[stage])] + [f"{stage}E"]
    if sorted(list_cases(cases, stage)) != ids:
        raise ValueError("stage missing cases or contains extra cases")
    metas = [metadata(cases, id_) for id_ in ids]
    for id_, m in zip(ids, metas):
        if (m["id"] != id_ or m["stage"] != stage or m["edge"] != id_.endswith("E")
                or m["scale"] not in ("mini", "full") or m["split"] not in ("dev", "holdout", "formal")
                or m["scale"] != metas[0]["scale"] or m["split"] != metas[0]["split"]):
            raise ValueError("inconsistent array manifest")
    return metas


def validate_config(metas, config):
    ids = {m["id"]: m["content_id"] for m in metas}
    if (config["content_ids"] != ids or set(config["F_bytes"]) != ids.keys()
            or config["scale"] != metas[0]["scale"] or config["split"] != metas[0]["split"]):
        raise ValueError("calibration does not match inputs")
    if "limits_ns" in config:
        budgets = config["limits_ns"]
        if (not isinstance(budgets, dict) or set(budgets) != ids.keys()
                or any(type(t) is not int or t <= 0 for t in budgets.values())
                or sum(budgets.values()) > STAGE_NS):
            raise ValueError("invalid per-case time budgets")
    caps = [limits(m, config["F_bytes"][m["id"]])[0] for m in metas]
    if config["scale"] == "full":
        if metas[0]["stage"] != "C" and not any(
                s < m["raw_bytes"] and m["family"] != "N" and not m["edge"]
                for s, m in zip(caps, metas)):
            raise ValueError("no compressible case below raw size")


def _measure_case(row, host, runner, exe, cases, work, remaining, tick, page):
    """Return an answer-side failure reason. Input and measurement errors propagate."""
    from array_cases import load_case
    case = load_case(cases, row["id"], saved_bytes=row["saved_bytes"])
    if (any(case[k] != row[k] for k in ("content_id", "memory_bytes", "saved_bytes"))
            or len(case["source"]) != row["raw_bytes"]):
        raise ValueError("case changed after manifest validation")
    row["trace"] = row["id"] + ".json"
    trace = work / row["trace"]
    try:
        record = run_case(host, exe, case, limit_ns=remaining, runner=runner)
    except host.CaseError as exc:
        write_json(trace, exc.evidence)
        row["elapsed_ns"] = _positive(exc.evidence["elapsed_ns"])
        return str(exc)
    try:
        row.update(elapsed_ns=_positive(record["elapsed_ns"]), sizes=record["sizes"],
                   max_bytes=max(1, *record["sizes"]))
        if row["elapsed_ns"] > remaining or record["encode_ns"] > row["encode_limit_ns"]:
            return "time limit"
        if record["peak_bytes"] > row["memory_bytes"]:
            return "memory limit"
        if row["max_bytes"] > row["saved_bytes"]:
            return "committed length limit"
        row.update(case_metrics(case, record, tick, page))
    finally:
        write_json(trace, record)


def run_stage(stage, *, out, kit, cases, work, cpus, calibration, allow_partial=False):
    """Calibration and qualification require a complete stage. Only submissions may opt in."""
    from runner import run
    metas = stage_cases(cases, stage)
    if calibration is not None:
        validate_config(metas, calibration)
    host = _host(kit)
    runner = partial(run, cpus=cpus)
    tick = max(1, math.ceil(10**9 * time.clock_getres(time.CLOCK_MONOTONIC_RAW)))
    page = os.sysconf("SC_PAGE_SIZE")
    rows = []
    result = {**VERSIONS, "task": "array", "stage": stage, "elapsed_ns": 0, "cases": rows,
              "tick_ns": tick, "page_bytes": page}
    budgets = (calibration or {}).get("limits_ns")
    pending = []
    for meta in metas:
        ident = meta["id"]
        frozen = None if calibration is None else calibration["F_bytes"][ident]
        saved, scratch, encoding = limits(meta, frozen)
        row = {k: meta[k] for k in ("id", "content_id", "raw_bytes", "family", "edge", "memory_bytes")}
        row.update(saved_bytes=saved, work_bytes=scratch, encode_limit_ns=encoding)
        rows.append(row)
        remaining = budgets[ident] if budgets else STAGE_NS - result["elapsed_ns"]
        row["limit_ns"] = remaining
        if budgets and allow_partial:
            from measurement import checkpoint
            directory = work.parent/"instances"/ident

            def measure_one(attempt):
                failure = _measure_case(row, host, runner, out/"bin"/"array", cases,
                                        attempt, remaining, tick, page)
                if failure is not None:
                    gc.collect()
                    return dict(row, status="invalid", reason=failure, **VERSIONS)
                return dict(row, status="valid", **VERSIONS)

            expected = row.copy()
            item = checkpoint(directory, measure_one)
            if item["status"] == "pending":
                pending.append(f"{ident}: {item['reason']}")
                rows[-1] = dict(expected, status="pending", reason=item["reason"])
                gc.collect()
                continue
            if (item["status"] not in ("valid", "invalid")
                    or any(item.get(k) != v for k, v in {**expected, **VERSIONS}.items())
                    or item["trace"] != ident + ".json"):
                raise ValueError("mismatched array instance checkpoint")
            shutil.copyfile(directory/item["attempt"]/item["trace"], work/item["trace"])
            rows[-1] = item
            result["elapsed_ns"] += _positive(item["elapsed_ns"])
            continue
        if remaining <= 0:
            if not allow_partial:
                return dict(result, status="invalid", reason=f"{ident}: stage deadline")
            row.update(status="skipped", reason="stage deadline", elapsed_ns=0)
            continue
        failure = _measure_case(row, host, runner, out/"bin"/"array", cases, work, remaining, tick, page)
        result["elapsed_ns"] += row["elapsed_ns"]
        if failure is not None:
            if not allow_partial:
                return dict(result, status="invalid", reason=f"{ident}: {failure}")
            row.update(status="invalid", reason=failure)
            # Runner exception tracebacks may retain the multi-GiB truth buffer.
            gc.collect()
        elif allow_partial:
            row["status"] = "valid"
    if pending:
        return dict(result, status="pending", reason="; ".join(pending))
    if allow_partial:
        failures = [f"{r['id']}: {r['reason']}" for r in rows if r["status"] != "valid"]
        if failures:
            return dict(result, status="partial", reason="; ".join(failures))
    if calibration is not None:
        result.update(stage_metrics(stage, rows, calibration))
    return dict(result, status="valid")


def measure(stage, *, out, kit, cases, work, cpus, calibration, allow_partial=False):
    if not calibration:
        raise ValueError("array stage requires frozen F_bytes")
    return run_stage(stage, out=out, kit=kit, cases=cases, work=work,
                     cpus=cpus, calibration=calibration, allow_partial=allow_partial)


if __name__ == "__main__":
    from array_calibrate import main
    main()
