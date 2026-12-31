"""Kinematic evidence on the same physical assembly, isolated from service checks."""
from __future__ import annotations
from copy import copy


def joint_view(ctx, runner):
    """Fork after STEP, spring and tooth measurement, before the first scheduled weld."""
    view = copy(ctx)
    for key in ("rows", "valid_joints", "valid_bodies", "body_of", "axes", "guides",
                "element_data", "chambers", "support_data", "spring_data", "mates", "world"):
        setattr(view, key, getattr(ctx, key).copy())
    view.joint_data = view.mates
    view.reg = copy(ctx.reg)
    view.reg.world = view.world
    view.reg.graph = ctx.reg.graph.copy()
    view.reg.checked = list(ctx.reg.checked)
    view.reg._features = ctx.reg._features.copy()
    view._joint_runner = copy(runner)
    for key, data in vars(runner).items():
        if isinstance(data, dict):
            setattr(view._joint_runner, key, data.copy())
    view._joint_runner.ctx = view
    return view


def run(ctx):
    # An existing complete design needs no duplicate graph or additional indices.
    if "principle" not in ctx.raw:
        ctx.principle = None
        return
    from .principle_graph import measure
    view = getattr(ctx, "_principle_view", ctx)
    if view is not ctx:
        # The measured patch and rigidity tests still apply. None of these welds
        # can establish an install step or a load path for the production design.
        from . import joints, elements
        joints.run(view, geometry_only=True)
        elements.run(view)
        del ctx._principle_view
    ctx.principle = measure(view)
