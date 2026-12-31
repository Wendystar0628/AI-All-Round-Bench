"""Physical evidence export shared by the public checker and the grading host."""

from __future__ import annotations

from collections import Counter
import json
import os
from pathlib import Path
from tempfile import NamedTemporaryFile

from .context import clean
from .runner import STAGES, plan


def dump_json(data, target):
    """Do not expose a partly-written JSON file on an interrupted run."""
    path = Path(target)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = None
    try:
        with NamedTemporaryFile(dir=path.parent, mode="w", suffix=".tmp", delete=False,
                                encoding="utf-8", errors="backslashreplace", newline="\n") as f:
            tmp = Path(f.name)
            json.dump(data, f, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
            f.write("\n")
        os.replace(tmp, path)
    finally:
        if tmp is not None:
            tmp.unlink(missing_ok=True)


def _matches(ctx, row):
    """Rows carry stable item keys and, where applicable, the affected indices."""
    only = ctx.only
    if not any(only.values()):
        return True
    affected = set(row.get("parts") or ())
    jid = row.get("joint")
    if not jid and row["id"] in ctx.joints:
        jid = row["id"]
    if jid in ctx.joints:
        affected.update(ctx.joints[jid]["parts"])
    if only["pairs"] and not any(a in affected and b in affected for a, b in only["pairs"]):
        return False
    if only["members"] and not affected.intersection(only["members"]):
        return False
    if only["joints"] and jid not in only["joints"]:
        return False
    for attr in ("state", "element", "circuit", "step"):
        wanted = only[attr + "s"]
        if not wanted:
            continue
        v = row.get(attr)
        if attr == "step" and v is None and row["group"] == "assembly":
            v = row["id"].split("/")[0]
        if attr == "state" and row.get("edge") is not None and v is None:
            edge = ctx.edges.get(str(row["edge"]), {})
            if set(wanted).intersection((edge.get("a"), edge.get("b"))):
                continue
        if v is None or str(v) not in wanted:
            return False
    return True


def summarize(rows):
    groups = {}
    for row in rows:
        tally = groups.setdefault(row["group"], Counter())
        tally["checks"] += 1
        tally["failed"] += int(not row["ok"])
        tally["unresolved"] += int(bool(row.get("unresolved")))
    return {g: dict(tally) for g, tally in sorted(groups.items())}


def outcomes(rows):
    """Disjoint counts. Repeated paths are not independent physical defects."""
    counts = dict(passed=0, failed=0, missing=0, unconfirmed=0, checker_error=0)
    uncertain_pairs = set()
    for row in rows:
        if row.get("checker_error") or row.get("numerical_error") or row["group"] == "checker":
            key = "checker_error"
        elif not row["ok"] and (row.get("dependency") or row.get("missing")
                               or row["group"] in ("input", "unclassified")):
            key = "missing"
        elif row.get("unresolved"):
            key = "unconfirmed"
            if row["group"] == "clearance.pair" and len(row.get("parts") or []) == 2:
                uncertain_pairs.add(tuple(sorted(row["parts"])))
        else:
            key = "passed" if row["ok"] else "failed"
        counts[key] += 1
    return {"counts": counts, "unconfirmed_clearance_pairs": len(uncertain_pairs)}


def _reported(row):
    # Inside a stage an unavailable input suppresses dependent calculations.
    # At export the missing prerequisite is itself a definite outcome.
    if (row.get("unresolved") and not row["ok"] and (row.get("dependency") or row.get("missing"))
            and not (row.get("checker_error") or row.get("numerical_error"))):
        export = dict(row)
        export.pop("unresolved")
        for key in ("cases", "reason"):
            if "unresolved_" + key in export:
                export["dependency_" + key] = export.pop("unresolved_" + key)
        return export
    return row


def report(ctx, modules=None, *, failures_only=False, groups=()):
    """Return only public physical data. Never attach private scoring artifacts."""
    stages = plan(modules)
    projected = any(ctx.only.values()) or bool(groups)
    complete = all(s in ctx.completed for s in stages) and not ctx.errors
    scope = {"stages": list(stages), "groups": list(groups), "filters": clean(ctx.only),
             "whole_machine": not projected and stages == STAGES,
             "failures_only": bool(failures_only)}
    selected = [_reported(r) for r in ctx.rows if r["group"] == "checker" or (
                (not groups or r["group"] in groups) and _matches(ctx, r))]
    failed = sum(not r["ok"] for r in selected)
    unresolved = sum(bool(r.get("unresolved")) for r in selected)
    states = ctx.only["states"]
    def subset(mapping):
        return {s: v for s, v in mapping.items() if not states or s in states}
    edges = {k: v for k, v in ctx.edges.items() if not states or
             v.get("a") in states or v.get("b") in states}
    return {
        "format": "transmission-check-v1",
        "scope": scope,
        "completed": list(ctx.completed), "errors": dict(ctx.errors),
        "ok": bool(complete and selected and not failed and not unresolved),
        "measured": len(selected), "failed": failed, "unresolved": unresolved,
        "summary": summarize(selected),
        "outcomes": outcomes(selected),
        "input_and_dependency_failures": sum(not r["ok"] for r in ctx.rows) - failed,
        "checks": [r for r in selected if not failures_only or not r["ok"] or r.get("unresolved")],
        "states": clean(subset(ctx.states)), "edges": clean(edges), "logic": clean(ctx.logic),
        "losses": clean(subset(ctx.losses)), "metrics": clean(ctx.metrics),
        "principle": clean(getattr(ctx, "principle", None)),
    }
