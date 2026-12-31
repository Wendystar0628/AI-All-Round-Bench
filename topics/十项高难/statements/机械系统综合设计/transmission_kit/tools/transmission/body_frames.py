"""Measured rigid-body reference frames in assembly coordinates (mm).

A guide supplies a point for moments and a translation direction. Neither
defines a shaft. Rotors retain the measured support axes used by motion.
"""

from typing import NamedTuple


ROTATING = ("spin", "carried")
Point = tuple[float, float, float]


class BodyFrame(NamedTuple):
    motion: str
    origin: Point
    guide: Point | None = None

    @property
    def shaft_origin(self):
        if self.motion == "park_slide":
            raise ValueError("驻车直线导向没有回转截面轴")
        return self.origin


BASE = BodyFrame("base", (0., 0., 0.))


def body_frame(ctx, bid):
    """Read measured data only. Input hints cannot provide a missing frame."""
    if bid == ctx.base:
        return BASE
    motion = ctx.bodies[bid]["motion"]
    if motion == "park_slide":
        if bid not in ctx.guides or bid not in ctx.guide_origins:
            raise ValueError(f"{bid}: 缺少实测驻车导向")
        return BodyFrame(motion, tuple(ctx.guide_origins[bid]), tuple(ctx.guides[bid]))
    if motion not in (*ROTATING, "slide", "spin_slide") or bid not in ctx.axes:
        raise ValueError(f"{bid}: 缺少实测支承或元件中心")
    return BodyFrame(motion, tuple(ctx.axes[bid]))
