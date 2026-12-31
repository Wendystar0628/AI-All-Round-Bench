"""Examiner-only finite engineering trials. No trust in submitted diagnostics."""
from __future__ import annotations

from argparse import ArgumentParser
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter
import json

from .submission import submission_files
from transmission.context import Context, clean
from transmission.loads_model import load_supports
from transmission.endurance import load_schedule, measure
from transmission.report import dump_json, report
from transmission.runner import STAGES, run
from .grade import KIT, StressDecisions
from .inventory import Inventory
from .states import admission
from .gear_strength import gear_strength

HOME = Path(__file__).resolve().parent
PACK = KIT
POLICY = "transmission-bench-v17"
FORMAT = "transmission-measure-v16"


def hash_file(path):
    with path.open("rb") as f:
        return __import__("hashlib").file_digest(f, "sha256").hexdigest()


def digest(data):
    return sha256(json.dumps(data, sort_keys=True, ensure_ascii=False, allow_nan=False,
                             separators=(",", ":")).encode()).hexdigest()


def physics(kit):
    """Bind the solver and physical inputs, independently of the later score calibration."""
    files = {}
    for folder in ("common","transmission"):
        for f in sorted((HOME.parent / folder).glob("*.py")):
            if not f.stem.startswith("view") and f.stem not in ("check", "quick_load", "__main__"):
                files[folder + "/" + f.name] = hash_file(f)
    for name in ("__init__", "grade", "inventory", "states", "gear_strength", "functions",
                 "meter", "parallel", "submission", "radial", "restart", "strength_pool", "evidence14"):
        files["private/" + name] = hash_file(HOME/(name + ".py"))
    for folder in ("library", "interface", "conditions"):
        for f in sorted((kit / folder).rglob("*")):
            if f.is_file():
                files[f.relative_to(kit).as_posix()] = hash_file(f)
    files["materials.json"] = hash_file(kit / "materials.json")
    return digest(files)


def _facts(ctx, states):
    """Extract measured facts without computing any points."""
    inv = Inventory(ctx)
    admitted = clean(admission(ctx, inv.network, inv.invalid_controls))
    strength = gear_strength(admitted, ctx.rows, states)
    oil = {}
    for name, c in ctx.oil.items():
        ends = [{k: x.get(k) for k in ("kind","element","side","support","connected","valid","flow")}
                for x in c.get("targets",{}).values()]
        oil[name] = dict(kind=c.get("kind"), element=c.get("element"),
                         port=bool((c.get("port") or {}).get("ok")), targets=ends,
                         **{k: bool(c.get(k)) for k in ("physical","geometry","submitted",
                             "connected","sealed","isolated","separate","flow")})
    return dict(admitted=admitted, gear_strength=strength, areas=clean(inv.areas),
                load_supports=sorted(load_supports(ctx)),
                unclassified=sorted(inv.unclassified), oil=clean(oil),
                controls={k: dict(circuit=e.get("circuit"),
                    installed=bool(ctx.element_data.get(k,{}).get("mechanical_ok")))
                    for k,e in ctx.elements.items()},
                verified_joints=sorted(ctx.valid_joints), installed=len(ctx.parts),
                locked=bool(ctx.park.get("locked")))


def collect(answer, work, *, kit=PACK, progress=False, version=None):
    kit = Path(kit).resolve(strict=True)
    path = Path(answer)
    if path.is_dir():
        path /= "assembly.json"
    path = path.resolve(strict=True)
    output = Path(work).resolve()
    output.mkdir(exist_ok=True, parents=True)
    from .restart import Snapshot
    start = perf_counter()
    source = hash_file(path)
    solids = submission_files(path.parent)
    revision = physics(kit)
    times = {}
    def log(*items):
        if progress:
            print(*items, flush=True)
    standalone = version is None
    if standalone:
        version = {"policy": POLICY}
    signature = digest([str(path), str(output), source, solids, revision, version])
    snapshot = Snapshot(output, signature, log)

    def stage(ctx, name, dt):
        lo, hi = ctx.stage_rows[name]
        bad = [r for r in ctx.rows[lo:hi] if not r["ok"] or r.get("unresolved")]
        times[name] = dt
        log(name, round(dt,2), len(ctx.rows), "failed",len(bad),
            [(r["id"],str(r.get("reason"))[:90]) for r in bad[:2]])
        if name == "gears":
            checks.finish_early()
        elif name == "oil":
            checks.dispatch_steps()
        elif name == "loads":
            ctx.stress_decisions = StressDecisions(ctx)
        elif name == "stress":
            if ctx.stress_decisions.skipped:
                log("score decisions", ctx.stress_decisions.skipped)
            # Per-angle forces and solvers have been consumed. Retain every
            # witness row and the support, loss and fatigue data used later.
            ctx._load_models.clear()
            for data in (ctx.loads, ctx.duty_loads):
                for load in data.values():
                    load.pop("cases", None)
        # On large machines a complete force history is several times the
        # size of the STEP graph. Save at durable dependency boundaries.
        # Oil has already fixed the worker inputs needed to rebuild loads.
        if (len(ctx.parts) < 100 or name in {"joints", "oil", "assembly", "motion"}):
            snapshot.save(ctx, times)
        log("elapsed", name, round(perf_counter()-start, 2))

    from contextlib import closing
    from .parallel import Checks
    with TemporaryDirectory(prefix="at12-", dir=output) as tmp, closing(Checks(log)) as checks:
        restored = snapshot.load(path, kit, tmp)
        if restored is None:
            ctx = Context(path, kit, tmp, preload=checks.read_solids)
            log("read assembly", len(ctx.parts), "parts", round(perf_counter() - start, 2))
        else:
            ctx, times = restored
        checks.enable(ctx)
        if "loads" in ctx.completed and "stress" not in ctx.completed:
            ctx.stress_decisions = StressDecisions(ctx)
        checks.resume(ctx)
        schedule = load_schedule(ctx)
        run(ctx,strict=True,on_stage=stage)
        if ctx.errors or tuple(ctx.completed) != STAGES or any(ctx.only.values()):
            raise ValueError(f"incomplete physical evaluation {ctx.errors}")
        reporting = perf_counter()
        data = report(ctx)
        if "shortcut" in ctx.motion:
            data["scope"]["motion_shortcut"] = ctx.motion["shortcut"]
        if ctx.motion.get("omitted"):
            data["scope"]["paths_not_needed"] = ctx.motion["omitted"]
            log("paths decided by measured endpoint interference", ctx.motion["omitted"])
        if ctx.stress_decisions.skipped:
            data["scope"]["stress_shortcuts"] = ctx.stress_decisions.skipped
        data.update(format=FORMAT, measurement_policy=POLICY, physics_sha256=revision,
                    assembly_sha256=source, files_sha256=solids, facts=_facts(ctx, data["states"]), seconds=times)
        log("base", data["failed"], data["metrics"].get("mass_kg"),data["metrics"].get("loss_W"))
        log("report seconds", round(perf_counter()-reporting, 3))
        endurance = perf_counter()
        data["endurance"] = measure(ctx, schedule)
        log("endurance seconds", round(perf_counter()-endurance, 3))
        if data["ok"] and all(t["ok"] for t in data["endurance"]["spectra"].values()):
            from transmission.performance14 import measure as performance
            data["performance14"] = clean(performance(ctx))
        data["elapsed_seconds"] = perf_counter()-start
        writing = perf_counter()
        dump_json(data,output/"evidence.json")
        log("write evidence seconds", round(perf_counter()-writing, 3))
        if standalone:
            snapshot.path.unlink(missing_ok=True)
        log("complete",data["failed"],data["unresolved"],
            round(data["elapsed_seconds"],2))
        return data


if __name__ == "__main__":
    p = ArgumentParser(allow_abbrev=False)
    p.add_argument("answer",type=Path)
    p.add_argument("--work",type=Path,required=True)
    p.add_argument("--kit",type=Path,default=PACK)
    p.add_argument("--progress",action="store_true")
    collect(**vars(p.parse_args()))
