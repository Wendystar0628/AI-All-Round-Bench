"""Ordered physical checks. No reference model or score weights are used here."""
from __future__ import annotations

from importlib import import_module
import time

# One order for full runs and every projection of it. Dependencies control
# scheduling, not credit. Partial results remain available to later stages.
_STAGES = {
    "input": (),
    "springs": ("input",),
    "gears": ("springs",),
    "joints": ("gears",),
    "elements": ("joints",),
    "parking": ("joints",),
    "kinematics": ("elements", "parking"),
    "principle": ("kinematics",),
    "oil": ("kinematics",),
    "ratings": ("oil",),
    "parts": ("oil",),
    "forms": ("parts",),
    "loads": ("ratings",),
    "stress": ("loads",),
    "losses": ("loads", "parts"),
    "assembly": ("elements", "parking"),
    "motion": ("parts", "ratings"),
}
STAGES = tuple(_STAGES)
_SPECIAL = {"springs": ("joints", "springs"), "ratings": ("elements", "ratings")}


def plan(modules=None):
    """Return the ordered, deduplicated dependency closure."""
    if isinstance(modules, str):
        modules = (modules,)
    wanted = {"input"}
    def add(name):
        if name in wanted:
            return
        if name not in _STAGES:
            raise ValueError(f"unknown module {name!r}")
        for dep in _STAGES[name]:
            add(dep)
        wanted.add(name)
    for name in STAGES if modules is None else modules:
        add(name)
    return tuple(stage for stage in STAGES if stage in wanted)


def run(ctx, modules=None, *, strict=False, on_stage=None):
    """Run selected checks including prerequisites, returning the same Context.

    An exception is a checker fault, never a measured violation. Keep the
    diagnostic evidence, but no official result may be issued on such a run.
    The optional callback is called as on_stage(ctx, stage, elapsed_seconds).
    """
    ordered = plan(modules)
    if not hasattr(ctx, "stage_rows"):
        ctx.stage_rows = {}
    for stage in ordered:
        if stage in ctx.completed or stage in ctx.errors:
            continue
        start = time.perf_counter()
        lo = 0 if stage == "input" else len(ctx.rows)
        try:
            if stage != "input":
                module, method = _SPECIAL.get(stage, (stage, "run"))
                getattr(import_module("." + module, __package__), method)(ctx)
            ctx.completed.append(stage)
        except Exception as exc:
            if strict:
                raise
            ctx.errors[stage] = f"{type(exc).__name__}: {exc}"
            ctx.issue("checker", stage, ctx.errors[stage], unresolved=True)
        ctx.stage_rows[stage] = (lo, len(ctx.rows))
        if on_stage is not None:
            on_stage(ctx, stage, time.perf_counter() - start)
    return ctx
