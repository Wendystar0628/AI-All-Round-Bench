"""Variation between known parking poses, used for grouped cut checks only."""

from dataclasses import dataclass


@dataclass
class Variation:
    force: float = 0.
    moment: float = 0.
    twist: float = 0.
    normal: float = 0.
    moving: bool = False
    radius_varies: bool = False


STILL = Variation()
