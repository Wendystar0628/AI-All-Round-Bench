"""Internal objects for the oil verifier. Never serialized as input."""

from __future__ import annotations

import math
import re
from dataclasses import dataclass, field

import cadquery as cq
import networkx as nx
from common.geometry import bounds
from common.model import located

from .context import answer_file
from .oil_geometry import OilError, Unresolved, need
from .step_integrity import read_step


def pressure_elements(ctx):
    """Standalone oil inspection can also run before mechanical measurement."""
    return getattr(ctx, "logic", {}).get("physical_elements", ctx.elements)


def pressure_commands(ctx):
    """Resolve pressures from the actual pistons and their valve commands.

    A working actuator can be pressurized on a test fixture even when its
    two shafts cannot supply a verified transmission constraint. Never use
    the solver's normalized set here: it loses repeated command names.
    """
    commands = {}
    elements = pressure_elements(ctx)
    for state in ctx.cases["state_limits"]:
        row = ctx.shift.get(state)
        active = row.get("engaged") if isinstance(row, dict) else None
        if (isinstance(active, list) and all(isinstance(e, str) and e in elements for e in active)
                and len(active) == len(set(active))):
            commands[state] = frozenset(active)
    return commands


def load_domain(ctx, seg, compressed=False):
    """Read exactly one closed AP214/AP242 mm solid in its host's frame."""
    key = "compressed_file" if compressed else "file"
    name = seg[key]
    need(
        isinstance(name, str) and re.fullmatch(r"fluid/[^/\\:]+\.[sS][tT][eE][pP]", name),
        "expected a single STEP file under fluid/",
    )
    path = answer_file(ctx.root, "fluid", name)
    need(path.parent == (ctx.root / "fluid").resolve(), "fluid file outside its directory")
    return located(read_step(path), ctx.parts[ctx.ref(seg["host"])].initial)


def records(rec, key, required=False):
    values = rec[key]
    need(
        isinstance(values, list)
        and (not required or len(values) > 0)
        and all(isinstance(item, dict) for item in values),
        "invalid " + key + " array",
    )
    return values


def identifier(rec, key="id"):
    result = rec[key]
    need(isinstance(result, str) and result, "empty or non-string " + key)
    return result


def normalized_refs(ctx, rec, key):
    names = rec[key]
    need(isinstance(names, list), "invalid " + key + " list")
    refs = [ctx.ref(item) for item in names]
    need(len(set(refs)) == len(refs), "duplicate instance in " + key)
    return refs


def key(*tokens):
    # Identifier strings are allowed to contain punctuation.
    return "/".join(str(t).replace("%", "%25").replace("/", "%2F") for t in tokens)


@dataclass(eq=False)
class Feature:
    row: dict
    segment: Segment
    kind: str = field(init=False)
    name: str = field(init=False)
    shape: cq.Shape | None = None
    # The union of these solids bounds all allowed oil, including RS clearances.
    extra: list = field(default_factory=list)
    data: dict = field(default_factory=dict)
    valid: bool = False

    def __post_init__(self):
        self.name = identifier(self.row)
        self.kind = identifier(self.row, "kind")


@dataclass(eq=False)
class Opening:
    row: dict
    segment: Segment
    name: str = field(init=False)
    kind: str = field(init=False)
    mate: Opening | None = None
    ring: Feature | None = None
    cap: cq.Shape | None = None
    extension: cq.Shape | None = None
    support: str | None = None
    valid: bool = False

    def __post_init__(self):
        self.name = identifier(self.row)
        self.kind = identifier(self.row, "kind")


@dataclass(eq=False)
class Segment:
    row: dict
    circuit: Circuit
    host: str
    body: str | None
    name: str = field(init=False)
    declared: cq.Shape | None = None
    compressed: cq.Shape | None = None
    actual: cq.Shape | None = None
    actual_end: cq.Shape | None = None
    chamber: dict | None = None
    features: dict[str, Feature] = field(default_factory=dict)
    openings: dict[str, Opening] = field(default_factory=dict)
    plugs: set = field(default_factory=set)
    backers: set = field(default_factory=set)
    seam_masks: list = field(default_factory=list)
    # Reconstructed fixed cuts are a fallback for a non-coincident STEP.
    reconstructed: bool = False
    valid: bool = True
    sealed: bool = True
    measured: bool = False
    step_ok: bool = True

    def __post_init__(self):
        self.name = identifier(self.row, "name")
        self.backers.add(self.host)

    def ends(self):
        return [self.actual] + ([self.actual_end] if self.actual_end is not None else [])

    def at_min(self):
        if self.chamber is not None and self.actual_end is not None:
            if (self.chamber["x_face"] - self.chamber["x_floor"]) * self.chamber["dx"] < 0:
                return self.actual_end
        return self.actual


@dataclass(eq=False)
class Circuit:
    row: dict
    name: str = field(init=False)
    kind: str = field(init=False)
    element: str | None = None
    segments: dict[str, Segment] = field(default_factory=dict)
    openings: dict[str, Opening] = field(default_factory=dict)
    port: Opening | None = None
    port_data: dict = field(default_factory=dict)
    graph: nx.Graph = field(default_factory=nx.Graph)
    rigid: nx.Graph = field(default_factory=nx.Graph)
    targets: dict = field(default_factory=dict)
    valid: bool = True
    isolated: bool = True
    separate: bool = True
    sealed: bool = True
    connected: bool = False
    flow: bool = False

    def __post_init__(self):
        self.name = identifier(self.row, "name")
        self.kind = identifier(self.row, "kind")
        need(self.kind in ("lube", "pressure"), "unknown circuit kind")

    @property
    def ball_r(self):
        return math.sqrt((16 if self.kind == "lube" else 10) / math.pi)


class Inspection:
    def __init__(self, ctx):
        self.ctx = ctx
        self.circuits: dict[str, Circuit] = {}
        self.segments: dict[str, Segment] = {}
        self.openings: dict[str, Opening] = {}
        self.features: dict[str, Feature] = {}
        self.material_boxes = {p: bounds(s) for p, s in ctx.world.items()}
        self.end_world = dict(ctx.world)
        self.end_boxes = dict(self.material_boxes)
        self.actual_boxes = {}
        self.seam_cache = {}
        self.path_cache = {}
        self.region_cache = {}
        self.rigid = {
            part: min(names) for names in nx.connected_components(ctx.reg.graph) for part in names
        }
        self.support_outlets = {}
        self.expected_supports = set()
        self.missing_support_bodies = set()
        self.seal_users = {}
        self.plugs = set()
        self.seen_rows = set()

    def fixed(self, a, b):
        return a == b or (a in self.rigid and self.rigid[a] == self.rigid.get(b))

    def emit(self, owner, category, name, ok, **values):
        """Rows are intentionally granular. Records use stable escaped IDs."""
        c = owner.circuit if isinstance(owner, Segment) else owner
        ids = [category]
        if c is not None:
            ids.append(c.name)
            values.setdefault("circuit", c.name)
            if c.element:
                values.setdefault("element", c.element)
        if isinstance(owner, Segment):
            ids.append(owner.name)
            values.setdefault("segment", owner.name)
            values.setdefault("parts", [owner.host])
        if name is not None:
            ids.append(name)
        ident = key(*ids)
        # Malformed duplicate identifiers must not overwrite an earlier check.
        suffix = 0
        while ident in self.seen_rows:
            suffix += 1
            ident = key(*ids, "duplicate", suffix)
        self.seen_rows.add(ident)
        self.ctx.emit("oil", ident, bool(ok), **values)

    def check(self, owner, category, name, fn, *args, seal=False, affect=True, **tag):
        try:
            values = fn(self, *args) or {}
        except Exception as exc:
            values = dict(getattr(exc, "values", {}))
            values["reason"] = str(exc) or type(exc).__name__
            if isinstance(exc, Unresolved) or not isinstance(
                exc, (OilError, KeyError, IndexError, TypeError, ValueError, OSError)
            ):
                values.update(unresolved=True, checker_error=getattr(exc, "cause_name", type(exc.__cause__ or exc).__name__))
            if isinstance(exc, KeyError):
                values["reason"] = "missing or unknown field/reference " + str(exc)
                values["dependency"] = str(exc.args[0]) if exc.args else category
            if affect and owner is not None:
                if seal:
                    owner.sealed = False
                else:
                    owner.valid = False
            self.emit(owner, category, name, False, **(tag | values))
            return False
        self.emit(owner, category, name, True, **(tag | values))
        return True
